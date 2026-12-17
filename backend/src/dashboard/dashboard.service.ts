import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../database/database.module';
import { checkIns, guests, invitations } from '../database/schema';

@Injectable()
export class DashboardService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  async statistics(): Promise<{
    totalGuests: number;
    admitted: number;
    notAdmitted: number;
    revoked: number;
    maleGuests: number;
    femaleGuests: number;
    byWho: Array<{
      who: string | null;
      totalGuests: number;
      admitted: number;
      notAdmitted: number;
      maleGuests: number;
      femaleGuests: number;
      cardsSent: number;
    }>;
  }> {
    const [row] = await this.db
      .select({
        totalGuests: sql<number>`count(distinct ${guests.id})::int`,
        admitted: sql<number>`count(distinct ${checkIns.id})::int`,
        revoked: sql<number>`count(distinct case when ${invitations.status} = 'REVOKED' then ${invitations.id} end)::int`,
        maleGuests: sql<number>`count(distinct case when ${guests.gender} = 'M' then ${guests.id} end)::int`,
        femaleGuests: sql<number>`count(distinct case when ${guests.gender} = 'F' then ${guests.id} end)::int`,
      })
      .from(guests)
      .leftJoin(invitations, eq(invitations.guestId, guests.id))
      .leftJoin(checkIns, eq(checkIns.invitationId, invitations.id));
    const groups = await this.db
      .select({
        who: guests.who,
        totalGuests: sql<number>`count(distinct ${guests.id})::int`,
        admitted: sql<number>`count(distinct ${checkIns.id})::int`,
        maleGuests: sql<number>`count(distinct case when ${guests.gender} = 'M' then ${guests.id} end)::int`,
        femaleGuests: sql<number>`count(distinct case when ${guests.gender} = 'F' then ${guests.id} end)::int`,
        cardsSent: sql<number>`count(distinct case when ${guests.cardSent} then ${guests.id} end)::int`,
      })
      .from(guests)
      .leftJoin(invitations, eq(invitations.guestId, guests.id))
      .leftJoin(checkIns, eq(checkIns.invitationId, invitations.id))
      .groupBy(guests.who)
      .orderBy(guests.who);
    return {
      totalGuests: row.totalGuests,
      admitted: row.admitted,
      notAdmitted: row.totalGuests - row.admitted,
      revoked: row.revoked,
      maleGuests: row.maleGuests,
      femaleGuests: row.femaleGuests,
      byWho: groups.map((group) => ({
        ...group,
        notAdmitted: group.totalGuests - group.admitted,
      })),
    };
  }
}
