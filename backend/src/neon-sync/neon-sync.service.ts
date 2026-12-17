import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, sql } from 'drizzle-orm';
import { Pool, type QueryResultRow } from 'pg';
import { CheckInsService } from '../check-ins/check-ins.service';
import { DATABASE, type Database } from '../database/database.module';
import { checkIns, guests, invitations } from '../database/schema';
import {
  findGuestMatches,
  type GuestIdentity,
} from './guest-matching';

interface RemoteCheckIn extends QueryResultRow, GuestIdentity {
  id: number;
  checked_in_at: Date | string | null;
}

interface LocalCandidate extends GuestIdentity {
  guestId: string;
  invitationId: string | null;
  invitationStatus: 'ACTIVE' | 'REVOKED' | null;
  checkedInAt: Date | null;
}

export interface NeonSyncSummary {
  confirmedRetrieved: number;
  localUpdated: number;
  alreadyEntered: number;
  unmatched: number;
  ambiguous: number;
  failedUpdates: number;
  unmatchedGuests: string[];
  ambiguousGuests: Array<{
    fullName: string;
    gender: string | null;
    who: string | null;
    matchingLocalGuests: number;
  }>;
  failedGuestUpdates: Array<{ fullName: string; reason: string }>;
}

@Injectable()
export class NeonSyncService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly checkInsService: CheckInsService,
  ) {}

  async syncConfirmed(guardId: string): Promise<NeonSyncSummary> {
    const connectionString = this.config.get<string>('NEON_DATABASE_URL');
    if (!connectionString) {
      throw new ServiceUnavailableException(
        'NEON_DATABASE_URL is not configured for the local backend',
      );
    }

    const neon = new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
    });
    let remoteGuests: RemoteCheckIn[];
    try {
      const result = await neon.query<RemoteCheckIn>(
        `SELECT id, full_name AS "fullName", gender, who, checked_in_at
         FROM remote_guests
         WHERE checked_in = TRUE
         ORDER BY id`,
      );
      remoteGuests = result.rows;
    } finally {
      await neon.end();
    }

    const localCandidates = await this.db
      .select({
        guestId: guests.id,
        fullName: guests.fullName,
        gender: guests.gender,
        who: guests.who,
        invitationId: invitations.id,
        invitationStatus: invitations.status,
        checkedInAt: checkIns.checkedInAt,
      })
      .from(guests)
      .leftJoin(
        invitations,
        sql`${invitations.id} = (
          SELECT latest.id
          FROM invitations AS latest
          WHERE latest.guest_id = ${guests.id}
          ORDER BY latest.created_at DESC, latest.id DESC
          LIMIT 1
        )`,
      )
      .leftJoin(checkIns, eq(checkIns.invitationId, invitations.id));

    const summary: NeonSyncSummary = {
      confirmedRetrieved: remoteGuests.length,
      localUpdated: 0,
      alreadyEntered: 0,
      unmatched: 0,
      ambiguous: 0,
      failedUpdates: 0,
      unmatchedGuests: [],
      ambiguousGuests: [],
      failedGuestUpdates: [],
    };

    for (const remoteGuest of remoteGuests) {
      const matches = findGuestMatches(remoteGuest, localCandidates);
      if (matches.length === 0) {
        summary.unmatched += 1;
        summary.unmatchedGuests.push(remoteGuest.fullName);
        continue;
      }
      if (matches.length > 1) {
        summary.ambiguous += 1;
        summary.ambiguousGuests.push({
          fullName: remoteGuest.fullName,
          gender: remoteGuest.gender,
          who: remoteGuest.who,
          matchingLocalGuests: matches.length,
        });
        continue;
      }

      const [localGuest] = matches;
      if (localGuest.checkedInAt) {
        summary.alreadyEntered += 1;
        continue;
      }
      if (
        !localGuest.invitationId ||
        localGuest.invitationStatus !== 'ACTIVE'
      ) {
        summary.failedUpdates += 1;
        summary.failedGuestUpdates.push({
          fullName: remoteGuest.fullName,
          reason: 'No active local invitation is available for this guest.',
        });
        continue;
      }

      const remoteTime = remoteGuest.checked_in_at
        ? new Date(remoteGuest.checked_in_at)
        : undefined;
      const result = await this.checkInsService.confirmByInvitationId(
        localGuest.invitationId,
        guardId,
        `neon:${remoteGuest.id}`,
        remoteTime && Number.isNaN(remoteTime.getTime())
          ? undefined
          : remoteTime,
      );
      if (result.status === 'CONFIRMED') {
        summary.localUpdated += 1;
      } else if (result.status === 'ALREADY_USED') {
        summary.alreadyEntered += 1;
      } else {
        summary.failedUpdates += 1;
        summary.failedGuestUpdates.push({
          fullName: remoteGuest.fullName,
          reason: `Local invitation could not be used (${result.status}).`,
        });
      }
    }

    return summary;
  }
}
