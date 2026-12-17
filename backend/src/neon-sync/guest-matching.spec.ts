import {
  findGuestMatches,
  normalizeGuestIdentity,
} from './guest-matching';

describe('guest identity matching', () => {
  const localGuests = [
    { guestId: 'one', fullName: '  Asha  Mnyamisi ', gender: 'F', who: 'Bride family' },
    { guestId: 'two', fullName: 'Asha Mnyamisi', gender: 'F', who: 'Groom family' },
    { guestId: 'three', fullName: 'Asha Mnyamisi', gender: 'F', who: 'Bride family' },
  ];

  it('normalizes whitespace and case across all identity fields', () => {
    expect(
      normalizeGuestIdentity({
        fullName: 'ASHA MNYAMISI',
        gender: 'f',
        who: ' bride   family ',
      }),
    ).toBe(normalizeGuestIdentity(localGuests[0]));
  });

  it('uses gender and who to distinguish otherwise identical names', () => {
    expect(
      findGuestMatches(
        { fullName: 'Asha Mnyamisi', gender: 'F', who: 'Groom family' },
        localGuests,
      ).map(({ guestId }) => guestId),
    ).toEqual(['two']);
  });

  it('returns all exact identity matches so callers can report ambiguity', () => {
    expect(
      findGuestMatches(
        { fullName: 'Asha Mnyamisi', gender: 'F', who: 'Bride family' },
        localGuests,
      ),
    ).toHaveLength(2);
  });
});
