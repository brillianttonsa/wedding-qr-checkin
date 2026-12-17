import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../database/database.module';
import { checkIns, guests, invitations } from '../database/schema';
import { qrFileNameForGuest } from '../common/qr-file-name';
import { StorageService } from '../common/storage.service';
import { CreateGuestDto, GuestQueryDto, UpdateGuestDto } from './guest.dto';

function normalizeGuestName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

@Injectable()
export class GuestsService {
  private readonly logger = new Logger(GuestsService.name);
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: StorageService,
  ) {}
  async create(dto: CreateGuestDto) {
    const [guest] = await this.db
      .insert(guests)
      .values({ fullName: dto.fullName.trim() })
      .returning();
    return guest;
  }
  async list(query: GuestQueryDto) {
    const filters = query.search
      ? [
          sql`${guests.fullName} ILIKE ${`%${query.search}%`}`,
        ]
      : [];
    if (query.status === 'revoked')
      filters.push(eq(invitations.status, 'REVOKED'));
    if (query.status === 'checked-in')
      filters.push(sql`${checkIns.id} IS NOT NULL`);
    if (query.status === 'not-checked-in')
      filters.push(sql`${checkIns.id} IS NULL`);
    if (query.who) filters.push(eq(guests.who, query.who));
    if (query.cardSent === 'sent') filters.push(eq(guests.cardSent, true));
    if (query.cardSent === 'not-sent') filters.push(eq(guests.cardSent, false));
    const rows = await this.db
      .select({
        id: guests.id,
        fullName: guests.fullName,
        gender: guests.gender,
        who: guests.who,
        cardSent: guests.cardSent,
        createdAt: guests.createdAt,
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
      .leftJoin(checkIns, eq(checkIns.invitationId, invitations.id))
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(guests.createdAt), desc(guests.id));
    return rows.map((guest) => ({
      ...guest,
      qrDownloadUrl:
        guest.invitationId && guest.invitationStatus === 'ACTIVE'
          ? `/api/invitations/${guest.invitationId}/qr`
          : null,
    }));
  }
  async whoCategories(): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ who: guests.who })
      .from(guests)
      .where(isNotNull(guests.who))
      .orderBy(guests.who);
    return rows.flatMap((row) => (row.who ? [row.who] : []));
  }
  async roster(gender: 'M' | 'F') {
    return this.db
      .select({
        fullName: guests.fullName,
        gender: guests.gender,
        who: guests.who,
      })
      .from(guests)
      .where(eq(guests.gender, gender))
      .orderBy(sql`lower(${guests.fullName})`, guests.fullName, guests.id);
  }
  async update(id: string, dto: UpdateGuestDto) {
    const normalizedName = normalizeGuestName(dto.fullName);
    const [duplicate] = await this.db
      .select({ id: guests.id })
      .from(guests)
      .where(
        and(
          sql`lower(regexp_replace(btrim(${guests.fullName}), '[[:space:]]+', ' ', 'g')) = ${normalizedName}`,
          sql`${guests.id} <> ${id}`,
        ),
      )
      .limit(1);
    if (duplicate)
      throw new ConflictException('A guest with this name already exists');
    const [guest] = await this.db
      .update(guests)
      .set({
        fullName: dto.fullName.trim(),
        gender: dto.gender,
        who: dto.who.trim(),
        updatedAt: new Date(),
      })
      .where(eq(guests.id, id))
      .returning();
    if (!guest) throw new NotFoundException('Guest not found');
    return guest;
  }
  async updateCardSent(id: string, cardSent: boolean) {
    const [guest] = await this.db
      .update(guests)
      .set({ cardSent, updatedAt: new Date() })
      .where(eq(guests.id, id))
      .returning();
    if (!guest) throw new NotFoundException('Guest not found');
    return guest;
  }
  async find(id: string) {
    const [guest] = await this.db
      .select()
      .from(guests)
      .where(eq(guests.id, id));
    if (!guest) throw new NotFoundException('Guest not found');
    return guest;
  }
  async remove(id: string): Promise<{ status: 'DELETED' }> {
    const deleted = await this.db.transaction(async (tx) => {
      const [guest] = await tx
        .select()
        .from(guests)
        .where(eq(guests.id, id));
      if (!guest) throw new NotFoundException('Guest not found');
      const guestInvitations = await tx
        .select({ id: invitations.id, qrFileName: invitations.qrFileName })
        .from(invitations)
        .where(eq(invitations.guestId, id));
      const invitationIds = guestInvitations.map((invitation) => invitation.id);
      if (invitationIds.length)
        await tx
          .delete(checkIns)
          .where(inArray(checkIns.invitationId, invitationIds));
      await tx.delete(invitations).where(eq(invitations.guestId, id));
      await tx.delete(guests).where(eq(guests.id, id));
      return { guest, invitations: guestInvitations };
    });

    await Promise.all(
      deleted.invitations.flatMap((invitation) => [
        this.removeQrBestEffort(invitation.qrFileName),
        this.removeCardBestEffort(
          qrFileNameForGuest(deleted.guest.fullName, invitation.id),
        ),
      ]),
    );
    return { status: 'DELETED' };
  }
  async removeAll(): Promise<{
    status: 'DELETED';
    deletedGuests: number;
    deletedInvitations: number;
    deletedCheckIns: number;
    deletedQrFiles: number;
    deletedCards: number;
  }> {
    const deleted = await this.db.transaction(async (tx) => {
      const deletedCheckIns = await tx
        .delete(checkIns)
        .returning({ id: checkIns.id });
      const deletedInvitations = await tx
        .delete(invitations)
        .returning({ id: invitations.id });
      const deletedGuests = await tx
        .delete(guests)
        .returning({ id: guests.id });
      return {
        deletedGuests: deletedGuests.length,
        deletedInvitations: deletedInvitations.length,
        deletedCheckIns: deletedCheckIns.length,
      };
    });
    const [deletedQrFiles, deletedCards] = await Promise.all([
      this.storage.removeAllQr(),
      this.storage.removeAllInvitationCards(),
    ]);
    return {
      status: 'DELETED',
      ...deleted,
      deletedQrFiles,
      deletedCards,
    };
  }
  private async removeQrBestEffort(fileName: string): Promise<void> {
    try {
      await this.storage.removeQr(fileName);
    } catch (error: unknown) {
      this.logger.error(
        `Could not remove QR file ${fileName}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
  private async removeCardBestEffort(fileName: string): Promise<void> {
    try {
      await this.storage.removeInvitationCard(fileName);
    } catch (error: unknown) {
      this.logger.error(
        `Could not remove invitation card ${fileName}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
