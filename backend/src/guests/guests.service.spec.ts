import type { Database } from '../database/database.module';
import { checkIns, guests, invitations } from '../database/schema';
import type { GuestQueryDto } from './guest.dto';
import { GuestsService } from './guests.service';

jest.mock('../database/database.module', () => ({
  DATABASE: Symbol('DATABASE'),
}));
jest.mock('../common/storage.service', () => ({
  StorageService: class StorageService {},
}));

describe('GuestsService.list', () => {
  it('returns an active QR download URL and avoids exposing revoked QR links', async () => {
    const rows = [
      {
        id: 'guest-1',
        fullName: 'Active Guest',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        invitationId: 'invitation-1',
        invitationStatus: 'ACTIVE',
        checkedInAt: null,
      },
      {
        id: 'guest-2',
        fullName: 'Revoked Guest',
        createdAt: new Date('2026-01-02T00:00:00Z'),
        invitationId: 'invitation-2',
        invitationStatus: 'REVOKED',
        checkedInAt: null,
      },
      {
        id: 'guest-3',
        fullName: 'Guest Without Invitation',
        createdAt: new Date('2026-01-03T00:00:00Z'),
        invitationId: null,
        invitationStatus: null,
        checkedInAt: null,
      },
    ];
    const query = {
      from: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockResolvedValue(rows),
    };
    const db = {
      select: jest.fn().mockReturnValue(query),
    } as unknown as Database;
    const service = new GuestsService(db, {} as never);

    const queryDto: GuestQueryDto = {};
    const result = await service.list(queryDto);

    expect(result).toHaveLength(3);
    expect(result[0].qrDownloadUrl).toBe('/api/invitations/invitation-1/qr');
    expect(result[1].qrDownloadUrl).toBeNull();
    expect(result[2].qrDownloadUrl).toBeNull();
  });
});

describe('GuestsService.roster', () => {
  it('filters by gender and sorts the exported roster alphabetically by name', async () => {
    const rows = [
      { fullName: 'Ahmed Mohamed', gender: 'M', who: 'Bride family' },
      { fullName: 'Zawadi Juma', gender: 'M', who: 'Friends' },
    ];
    const query = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockResolvedValue(rows),
    };
    const db = {
      select: jest.fn().mockReturnValue(query),
    } as unknown as Database;
    const service = new GuestsService(db, {} as never);

    await expect(service.roster('M')).resolves.toEqual(rows);
    expect(query.where).toHaveBeenCalledTimes(1);
    expect(query.orderBy).toHaveBeenCalledTimes(1);
  });
});

describe('GuestsService.removeAll', () => {
  it('clears attendance, invitations, guests, and stored assets while preserving users', async () => {
    const transaction = {
      delete: jest.fn((table: unknown) => ({
        returning: jest.fn().mockResolvedValue(
          table === checkIns
            ? [{ id: 'check-in-1' }]
            : table === invitations
              ? [{ id: 'invitation-1' }]
              : [{ id: 'guest-1' }],
        ),
      })),
    };
    const db = {
      transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    } as unknown as Database;
    const storage = {
      removeAllQr: jest.fn().mockResolvedValue(1),
      removeAllInvitationCards: jest.fn().mockResolvedValue(2),
    };
    const service = new GuestsService(db, storage as never);

    await expect(service.removeAll()).resolves.toEqual({
      status: 'DELETED',
      deletedGuests: 1,
      deletedInvitations: 1,
      deletedCheckIns: 1,
      deletedQrFiles: 1,
      deletedCards: 2,
    });
    expect(transaction.delete).toHaveBeenNthCalledWith(1, checkIns);
    expect(transaction.delete).toHaveBeenNthCalledWith(2, invitations);
    expect(transaction.delete).toHaveBeenNthCalledWith(3, guests);
    expect(storage.removeAllQr).toHaveBeenCalledTimes(1);
    expect(storage.removeAllInvitationCards).toHaveBeenCalledTimes(1);
  });
});
