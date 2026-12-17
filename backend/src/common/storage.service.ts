import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export function resolveStorageRoot(
  configuredRoot: string,
  moduleDirectory: string,
): string {
  if (isAbsolute(configuredRoot)) return resolve(configuredRoot);

  let projectRoot = moduleDirectory;
  while (true) {
    if (
      existsSync(join(projectRoot, 'package.json')) &&
      existsSync(join(projectRoot, 'src', 'main.ts'))
    ) {
      return resolve(projectRoot, configuredRoot);
    }

    const parentDirectory = dirname(projectRoot);
    if (parentDirectory === projectRoot) break;
    projectRoot = parentDirectory;
  }

  throw new Error('Could not locate the backend project root for file storage');
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;
  constructor(config: ConfigService) {
    const configuredRoot = config.getOrThrow<string>('STORAGE_DIR');
    this.root = resolveStorageRoot(configuredRoot, __dirname);
  }
  async onModuleInit(): Promise<void> {
    await Promise.all(
      ['qr-codes', 'invitation-cards', 'templates'].map((dir) =>
        mkdir(join(this.root, dir), { recursive: true }),
      ),
    );
    this.logger.log(`Storage root: ${this.root}`);
  }
  qrPath(fileName: string): string {
    return join(this.root, 'qr-codes', this.safeFileName(fileName));
  }
  invitationCardPath(fileName: string): string {
    return join(
      this.root,
      'invitation-cards',
      this.safeFileName(fileName),
    );
  }
  templatePath(fileName: string): string {
    return join(this.root, 'templates', this.safeFileName(fileName));
  }
  async removeQr(fileName: string): Promise<void> {
    await this.removeFile(this.qrPath(fileName));
  }
  async removeInvitationCard(fileName: string): Promise<void> {
    await this.removeFile(this.invitationCardPath(fileName));
  }
  async removeAllQr(): Promise<number> {
    return this.removeAllPngFiles(join(this.root, 'qr-codes'));
  }
  async removeAllInvitationCards(): Promise<number> {
    return this.removeAllPngFiles(join(this.root, 'invitation-cards'));
  }
  private async removeAllPngFiles(directory: string): Promise<number> {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = entries.filter(
      (entry) => entry.isFile() && /\.png$/i.test(entry.name),
    );
    await Promise.all(
      files.map((entry) => this.removeFile(join(directory, entry.name))),
    );
    return files.length;
  }
  private async removeFile(filePath: string): Promise<void> {
    try {
      await unlink(filePath);
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      )
        return;
      throw error;
    }
  }
  private safeFileName(fileName: string): string {
    if (!/^[\p{L}\p{M}\p{N}_-]+\.png$/u.test(fileName))
      throw new Error('Unsafe storage file name');
    return fileName;
  }
}
