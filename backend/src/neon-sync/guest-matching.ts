export interface GuestIdentity {
  fullName: string;
  gender: string | null;
  who: string | null;
}

export function normalizeGuestIdentity(identity: GuestIdentity): string {
  return [identity.fullName, identity.gender, identity.who]
    .map((value) =>
      (value ?? '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('en-US'),
    )
    .join('\u0000');
}

export function findGuestMatches<T extends GuestIdentity>(
  identity: GuestIdentity,
  candidates: T[],
): T[] {
  const key = normalizeGuestIdentity(identity);
  return candidates.filter(
    (candidate) => normalizeGuestIdentity(candidate) === key,
  );
}
