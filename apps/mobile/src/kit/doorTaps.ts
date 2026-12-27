const out = new Map<string, Set<string>>();

/** The people whose online Arrived is still out from Scan a code: already stored as waiting, so Check-in leaves them alone until it is answered. */
export function tapsOut(accountId: string, eventId: string): Set<string> {
  const key = `${accountId}.${eventId}`;
  const people = out.get(key) ?? new Set<string>();
  out.set(key, people);

  return people;
}
