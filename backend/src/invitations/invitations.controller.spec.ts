import * as XLSX from 'xlsx';
jest.mock('archiver', () => ({ ZipArchive: class ZipArchive {} }));
jest.mock('../auth/jwt-auth.guard', () => ({
  JwtAuthGuard: class JwtAuthGuard {},
}));
jest.mock('../auth/roles.guard', () => ({
  RolesGuard: class RolesGuard {},
}));
jest.mock('./invitations.service', () => ({
  InvitationsService: class InvitationsService {},
}));
import { InvitationsController } from './invitations.controller';
import type { InvitationsService } from './invitations.service';

describe('InvitationsController.import', () => {
  function makeFile(rows: Array<Record<string, string>>): {
    originalname: string;
    buffer: Buffer;
  } {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(rows),
      'Guests',
    );
    return {
      originalname: 'guests.xlsx',
      buffer: XLSX.write(workbook, {
        type: 'buffer',
        bookType: 'xlsx',
      }) as Buffer,
    };
  }

  it('validates imported names, gender, and who details per row', async () => {
    const register = jest.fn().mockResolvedValue({
      guest: {
        id: 'guest-1',
        fullName: 'Ahmed Mohamed',
      },
      invitation: {
        id: 'invitation-1',
        qrFileName: 'invitation_invitation-1.png',
      },
      qrDownloadUrl: '/api/invitations/invitation-1/qr',
    });
    const controller = new InvitationsController({
      register,
    } as unknown as InvitationsService);

    const file = makeFile([
      { full_name: 'Ahmed Mohamed', gender: 'M', who: 'Bride family' },
      { full_name: '  ahmed   mohamed ', gender: 'F', who: 'Groom family' },
      { full_name: 'Second Ahmed', gender: 'F', who: 'Groom family' },
      { full_name: 'Invalid gender', gender: 'X', who: 'Friends' },
      { full_name: '   ', gender: 'F', who: 'Friends' },
    ]);
    const result = await controller.import(file);

    expect(result.successful).toHaveLength(2);
    expect(result.failed).toHaveLength(3);
    expect(result.failed[0]).toMatchObject({
      row: 3,
      error: 'A guest with this name is duplicated in the uploaded file',
    });
    expect(result.failed[1].row).toBe(5);
    expect(result.failed[2].row).toBe(6);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it('requires all expected spreadsheet columns', async () => {
    const controller = new InvitationsController({
      register: jest.fn(),
    } as unknown as InvitationsService);

    await expect(
      controller.import(makeFile([{ full_name: 'Ahmed Mohamed' }])),
    ).rejects.toThrow('File must contain a gender column (M or F)');
  });

  it('surfaces unexpected registration failures instead of returning a success-shaped import result', async () => {
    const controller = new InvitationsController({
      register: jest.fn().mockRejectedValue(new Error('database unavailable')),
    } as unknown as InvitationsService);

    const file = makeFile([
      { full_name: 'Ahmed Mohamed', gender: 'M', who: 'Bride family' },
    ]);
    await expect(controller.import(file)).rejects.toThrow(
      'database unavailable',
    );
  });
});
