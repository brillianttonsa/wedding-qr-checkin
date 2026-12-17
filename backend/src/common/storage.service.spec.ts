import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { resolveStorageRoot, StorageService } from './storage.service';

jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

describe('StorageService bulk asset removal', () => {
  let storageRoot: string | undefined;

  afterEach(async () => {
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    storageRoot = undefined;
  });

  it('resolves relative storage paths from the backend project root', () => {
    const storage = new StorageService({
      getOrThrow: () => './storage',
    } as ConfigService);

    expect(storage.qrPath('guest.png')).toBe(
      resolve(__dirname, '../../storage/qr-codes/guest.png'),
    );
  });

  it('resolves relative storage paths correctly from the Nest compiled layout', () => {
    const projectRoot = resolve(__dirname, '../..');
    const compiledModuleDirectory = join(projectRoot, 'dist', 'src', 'common');

    expect(resolveStorageRoot('./storage', compiledModuleDirectory)).toBe(
      resolve(projectRoot, 'storage'),
    );
  });

  it('removes QR PNGs without touching non-PNG files or templates', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-storage-test-'));
    storageRoot = directory;
    const storage = new StorageService({
      getOrThrow: () => directory,
    } as ConfigService);
    await storage.onModuleInit();
    await writeFile(storage.qrPath('guest.png'), 'qr');
    await writeFile(join(directory, 'qr-codes', 'notes.txt'), 'keep');
    await writeFile(storage.templatePath('card_template.png'), 'template');

    await expect(storage.removeAllQr()).resolves.toBe(1);
    await expect(readdir(join(directory, 'qr-codes'))).resolves.toEqual([
      'notes.txt',
    ]);
    await expect(readdir(join(directory, 'templates'))).resolves.toEqual([
      'card_template.png',
    ]);
  });

  it('removes stored card PNGs only', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wedding-storage-test-'));
    storageRoot = directory;
    const storage = new StorageService({
      getOrThrow: () => directory,
    } as ConfigService);
    await storage.onModuleInit();
    await writeFile(storage.invitationCardPath('guest-card.png'), 'card');
    await mkdir(join(directory, 'invitation-cards', 'archive'));

    await expect(storage.removeAllInvitationCards()).resolves.toBe(1);
    await expect(readdir(join(directory, 'invitation-cards'))).resolves.toEqual([
      'archive',
    ]);
  });
});
