import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import QRCode from 'qrcode';
import type { StorageService } from '../common/storage.service';
import type { Database } from '../database/database.module';
import { checkIns, invitations } from '../database/schema';
import { makeCard } from '../make-card';
import { InvitationsService } from './invitations.service';

jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('qrcode', () => ({
  __esModule: true,
  default: { toBuffer: jest.fn() },
}));
jest.mock('../make-card', () => ({
  makeCard: jest.fn(),
}));
jest.mock('../database/database.module', () => ({
  DATABASE: Symbol('DATABASE'),
}));

describe('InvitationsService.register', () => {
  let storageRoot: string | undefined;

  afterEach(async () => {
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    storageRoot = undefined;
  });

  it('stores a hash and writes QR output containing only the opaque token URL', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-qr-test-'));
    storageRoot = directory;
    const generatedQr = Buffer.from('generated QR image');
    const toBuffer = jest.mocked(QRCode.toBuffer);
    toBuffer.mockResolvedValue(generatedQr);
    const insertedValues: unknown[] = [];
    const transaction = {
      execute: jest.fn().mockResolvedValue(undefined),
      select: jest.fn(() => ({
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
      })),
      insert: jest.fn(() => ({
        values: jest.fn((value: unknown) => {
          insertedValues.push(value);
        }),
      })),
    };
    const runTransaction = jest.fn(
      (callback: (tx: typeof transaction) => Promise<void>) =>
        callback(transaction),
    );
    const db = {
      transaction: runTransaction,
      select: jest.fn(() => ({
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
      })),
    } as unknown as Database;
    const storage = {
      qrPath: jest.fn((fileName: string) => join(directory, fileName)),
      removeQr: jest.fn(),
    };
    const config = {
      getOrThrow: jest.fn(() => 'https://wedding.example/check-in'),
    } as unknown as ConfigService;
    const service = new InvitationsService(
      db,
      storage as unknown as StorageService,
      config,
    );

    const result = await service.register({
      fullName: 'Ahmed Mohamed',
      gender: 'M',
      who: 'Bride’s family',
    });

    expect(result.guest).toEqual({
      id: expect.any(String),
      fullName: 'Ahmed Mohamed',
      gender: 'M',
      who: 'Bride’s family',
    });
    expect(result.invitation.qrFileName).toMatch(
      /^Ahmed_Mohamed_[0-9a-f-]{36}\.png$/,
    );
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(toBuffer.mock.calls).toHaveLength(1);

    const qrPayload = toBuffer.mock.calls[0]?.[0];
    if (typeof qrPayload !== 'string')
      throw new Error('QR generator did not receive a URL string');
    const qrUrl = new URL(qrPayload);
    const token = qrUrl.searchParams.get('token');
    expect(qrUrl.searchParams.getAll('token')).toHaveLength(1);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(qrUrl.searchParams.size).toBe(1);
    expect(qrUrl.toString()).not.toContain('Ahmed');

    const savedInvitation = insertedValues[1] as {
      tokenHash: string;
      qrFileName: string;
    };
    expect(savedInvitation.tokenHash).toBe(service.hashToken(token!));
    expect(savedInvitation.qrFileName).toBe(result.invitation.qrFileName);
    expect(JSON.stringify(savedInvitation)).not.toContain(token);
    expect(insertedValues[0]).toEqual({
      id: result.guest.id,
      fullName: 'Ahmed Mohamed',
      gender: 'M',
      who: 'Bride’s family',
    });

    const png = await readFile(storage.qrPath(result.invitation.qrFileName));
    expect(png).toEqual(generatedQr);
  });

  it('rejects a name already in the guest list before generating a QR code', async () => {
    const toBuffer = jest.mocked(QRCode.toBuffer);
    toBuffer.mockClear();
    const selectQuery = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'existing-guest' }]),
    };
    const service = new InvitationsService(
      { select: jest.fn().mockReturnValue(selectQuery) } as unknown as Database,
      {} as StorageService,
      {} as ConfigService,
    );

    await expect(
      service.register({
        fullName: '  ahmed   mohamed ',
        gender: 'M',
        who: 'Bride family',
      }),
    ).rejects.toThrow('A guest with this name already exists');
    expect(toBuffer).not.toHaveBeenCalled();
  });
});

describe('InvitationsService.cardFile', () => {
  let storageRoot: string | undefined;

  afterEach(async () => {
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    storageRoot = undefined;
  });

  it('uses the guest name and their existing active QR image, then stores the card', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-card-test-'));
    storageRoot = directory;
    const templatePath = join(directory, 'card_template.png');
    const qrPath = join(directory, 'guest-qr.png');
    const cardDirectory = join(directory, 'invitation-cards');
    await mkdir(cardDirectory, { recursive: true });
    const templatePng = Buffer.from('card template');
    const qrPng = Buffer.from('existing check-in QR');
    const cardPng = Buffer.from('composed invitation card');
    await writeFile(templatePath, templatePng);
    await writeFile(qrPath, qrPng);

    const invitation = {
      id: '258159dd-c7b8-4a86-addb-9b7b04056b1f',
      fullName: 'Ahmed Mohamed',
      storedFileName: 'guest-qr.png',
      status: 'ACTIVE',
    };
    const query = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([invitation]),
    };
    const db = {
      select: jest.fn().mockReturnValue(query),
    } as unknown as Database;
    const storage = {
      templatePath: jest.fn(() => templatePath),
      qrPath: jest.fn(() => qrPath),
      invitationCardPath: jest.fn((fileName: string) =>
        join(cardDirectory, fileName),
      ),
    };
    const renderCard = jest.mocked(makeCard);
    renderCard.mockResolvedValue(cardPng);
    const service = new InvitationsService(
      db,
      storage as unknown as StorageService,
      {} as ConfigService,
    );

    const result = await service.cardFile(invitation.id);

    expect(renderCard).toHaveBeenCalledWith(
      invitation.fullName,
      templatePng,
      qrPng,
    );
    expect(result.fileName).toBe(
      'Ahmed_Mohamed_258159dd-c7b8-4a86-addb-9b7b04056b1f.png',
    );
    expect(result.content).toEqual(cardPng);
    await expect(readFile(join(cardDirectory, result.fileName))).resolves.toEqual(
      cardPng,
    );
  });

  it('reports a missing saved QR image as a clear not-found error', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-card-missing-qr-'));
    storageRoot = directory;
    const invitation = {
      id: '258159dd-c7b8-4a86-addb-9b7b04056b1f',
      fullName: 'Ahmed Mohamed',
      storedFileName: 'missing-qr.png',
      status: 'ACTIVE',
    };
    const query = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([invitation]),
    };
    const service = new InvitationsService(
      { select: jest.fn().mockReturnValue(query) } as unknown as Database,
      {
        qrPath: jest.fn((fileName: string) => join(directory, fileName)),
      } as unknown as StorageService,
      {} as ConfigService,
    );

    await expect(service.cardFile(invitation.id)).rejects.toThrow(
      new NotFoundException(
        'The saved QR image for this invitation is missing. Restore it from backup, or reissue the invitation if the guest has not checked in.',
      ),
    );
  });

  it('generates a name-prefixed card for every active invitation', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-card-archive-test-'));
    storageRoot = directory;
    const templatePath = join(directory, 'card_template.png');
    const qrPath = join(directory, 'guest-qr.png');
    const cardDirectory = join(directory, 'invitation-cards');
    await mkdir(cardDirectory, { recursive: true });
    await writeFile(templatePath, Buffer.from('card template'));
    await writeFile(qrPath, Buffer.from('existing check-in QR'));
    const issued = [
      {
        id: '258159dd-c7b8-4a86-addb-9b7b04056b1f',
        fullName: 'Ahmed Mohamed',
        storedFileName: 'guest-qr.png',
      },
    ];
    const query = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue(issued),
    };
    const db = {
      select: jest.fn().mockReturnValue(query),
    } as unknown as Database;
    const storage = {
      templatePath: jest.fn(() => templatePath),
      qrPath: jest.fn(() => qrPath),
      invitationCardPath: jest.fn((fileName: string) =>
        join(cardDirectory, fileName),
      ),
    };
    const renderCard = jest.mocked(makeCard);
    renderCard.mockResolvedValue(Buffer.from('composed invitation card'));
    const service = new InvitationsService(
      db,
      storage as unknown as StorageService,
      {} as ConfigService,
    );

    const files = await service.allCardFiles();

    expect(files[0]?.fileName).toBe(
      'Ahmed_Mohamed_258159dd-c7b8-4a86-addb-9b7b04056b1f.png',
    );
    expect(files[0]?.content).toEqual(Buffer.from('composed invitation card'));
    await expect(
      readFile(join(cardDirectory, files[0]!.fileName)),
    ).resolves.toEqual(Buffer.from('composed invitation card'));
  });
});

describe('InvitationsService bulk deletion', () => {
  it('deletes check-ins and invitations before removing QR files', async () => {
    const checkInRows = [{ id: 'check-in-1' }];
    const invitationRows = [{ id: 'invitation-1' }, { id: 'invitation-2' }];
    const tx = {
      delete: jest.fn((table: unknown) => ({
        returning: jest.fn().mockResolvedValue(
          table === checkIns ? checkInRows : invitationRows,
        ),
      })),
    };
    const db = {
      transaction: jest.fn(
        (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    } as unknown as Database;
    const storage = {
      removeAllQr: jest.fn().mockResolvedValue(2),
    };
    const service = new InvitationsService(
      db,
      storage as unknown as StorageService,
      {} as ConfigService,
    );

    await expect(service.deleteAllQr()).resolves.toEqual({
      status: 'DELETED',
      deletedInvitations: 2,
      deletedCheckIns: 1,
      deletedQrFiles: 2,
    });
    expect(tx.delete).toHaveBeenNthCalledWith(1, checkIns);
    expect(tx.delete).toHaveBeenNthCalledWith(2, invitations);
    expect(storage.removeAllQr).toHaveBeenCalledTimes(1);
  });
});
