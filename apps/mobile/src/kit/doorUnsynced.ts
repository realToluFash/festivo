import { useSyncExternalStore } from 'react';

const counts = new Map<string, number>();
const listeners = new Set<() => void>();
const keyOf = (accountId: string, eventId: string) => `${accountId}.${eventId}`;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function showUnsynced(accountId: string, eventId: string, count: number): void {
  if (count > 0) counts.set(keyOf(accountId, eventId), count);
  else counts.delete(keyOf(accountId, eventId));
  for (const listener of listeners) listener();
}

/** How many offline arrivals had no sync confirmation when the event was refused, the same on both door screens. */
export function useUnsynced(accountId: string | null, eventId: string): number {
  return useSyncExternalStore(subscribe, () =>
    accountId == null ? 0 : (counts.get(keyOf(accountId, eventId)) ?? 0),
  );
}
