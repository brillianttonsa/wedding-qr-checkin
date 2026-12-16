import { type Database } from '../database/database.module';
jest.mock('../database/database.module', () => ({
  DATABASE: Symbol('DATABASE'),
}));
jest.mock('../invitations/invitations.service', () => ({
  InvitationsService: class InvitationsService {},
}));
import type { InvitationsService } from '../invitations/invitations.service';
import { CheckInsService } from './check-ins.service';

describe('CheckInsService.verify', () => {
  async function verifyRecord(record?: {
    invitationId: string;
    status: 'ACTIVE' | 'REVOKED';
    guestName: string;
    checkInId: string | null;
  }) {
    const select = jest.fn();
    const query = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue(record ? [record] : []),
    };
    select.mockReturnValue(query);
    const db = { select } as unknown as Database;
    const hashToken = jest.fn().mockReturnValue('hashed-token');
    const invitations = { hashToken } as unknown as InvitationsService;
    const service = new CheckInsService(db, invitations);

    return { result: await service.verify('opaque-token'), select, hashToken };
  }

  it('reports valid, revoked, used, and unknown tokens without recording admission', async () => {
    const valid = await verifyRecord({
      invitationId: 'inv-1',
      status: 'ACTIVE',
      guestName: 'Ahmed',
      checkInId: null,
    });
    expect(valid.result).toEqual({
      status: 'VALID',
      invitationId: 'inv-1',
      guestName: 'Ahmed',
    });
    expect(valid.select).toHaveBeenCalledTimes(1);
    expect(valid.hashToken).toHaveBeenCalledWith('opaque-token');

    expect(
      (
        await verifyRecord({
          invitationId: 'inv-2',
          status: 'REVOKED',
          guestName: 'Ahmed',
          checkInId: null,
        })
      ).result,
    ).toEqual({ status: 'REVOKED' });
    expect(
      (
        await verifyRecord({
          invitationId: 'inv-3',
          status: 'ACTIVE',
          guestName: 'Ahmed',
          checkInId: 'check-in-1',
        })
      ).result,
    ).toEqual({ status: 'ALREADY_USED' });
    expect((await verifyRecord()).result).toEqual({ status: 'INVALID' });
  });
});
