import { qrFileNameForGuest } from './qr-file-name';

describe('qrFileNameForGuest', () => {
  it('uses a sanitized guest name and a unique invitation suffix', () => {
    expect(qrFileNameForGuest('Ahmed Mohamed', 'invitation-id')).toBe(
      'Ahmed_Mohamed_invitation-id.png',
    );
    expect(qrFileNameForGuest('محمد علي', 'invitation-id')).toBe(
      'محمد_علي_invitation-id.png',
    );
  });

  it('falls back for names without filename-safe characters and limits name length', () => {
    expect(qrFileNameForGuest('../', 'invitation-id')).toBe(
      'guest_invitation-id.png',
    );
    expect(qrFileNameForGuest('A'.repeat(100), 'invitation-id')).toBe(
      `${'A'.repeat(80)}_invitation-id.png`,
    );
  });
});
