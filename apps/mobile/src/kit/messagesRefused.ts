/** Each account's events whose Messages Soirely refused, held in memory while the app runs, as a failed read cannot show that access came back (sc-212500). */
const refused = new Set<string>();
const keyOf = (accountId: string | null, eventId: string) => `${accountId ?? ''}.${eventId}`;

export function keepRefused(accountId: string | null, eventId: string): void {
  refused.add(keyOf(accountId, eventId));
}

const watching = new Map<string, Set<() => void>>();

/** Hears a refusal found for the event by any page, as one left before its lookup answered still finds it (sc-217042). */
export function watchRefused(
  accountId: string | null,
  eventId: string,
  told: () => void,
): () => void {
  const key = keyOf(accountId, eventId);
  const here = watching.get(key) ?? new Set();
  watching.set(key, here.add(told));

  return () => {
    here.delete(told);
    if (here.size === 0 && watching.get(key) === here) watching.delete(key);
  };
}

export function tellRefused(accountId: string | null, eventId: string): void {
  keepRefused(accountId, eventId);
  for (const told of [...(watching.get(keyOf(accountId, eventId)) ?? [])]) told();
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
