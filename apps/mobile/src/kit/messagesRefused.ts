/** Each account's events whose Messages Soirely refused, held in memory while the app runs, as a failed read cannot show that access came back (sc-212500). */
const refused = new Set<string>();
const keyOf = (accountId: string | null, eventId: string) => `${accountId ?? ''}.${eventId}`;

export function keepRefused(accountId: string | null, eventId: string): void {
  refused.add(keyOf(accountId, eventId));
}

export function wasRefused(accountId: string | null, eventId: string): boolean {
  return refused.has(keyOf(accountId, eventId));
}

/** The event's list was read again, so access is back. */
export function letIn(accountId: string | null, eventId: string): void {
  refused.delete(keyOf(accountId, eventId));
}

/** At sign-out. */
export function forgetRefused(): void {
  refused.clear();
}
