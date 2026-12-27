import { useSyncExternalStore } from 'react';

/** Offline arrivals refused as their guest was erased, not yet acknowledged, and the total a screen reader last said (sc-213108). */
export interface RefusedArrivalCount {
  count: number;
  said: number;
}

export const NONE_REFUSED: RefusedArrivalCount = { count: 0, said: 0 };

const kept = new Map<string, RefusedArrivalCount>();
const listeners = new Set<() => void>();
const keyOf = (accountId: string, eventId: string) => `${accountId}.${eventId}`;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function refusedShown(accountId: string, eventId: string): RefusedArrivalCount {
  return kept.get(keyOf(accountId, eventId)) ?? NONE_REFUSED;
}

export function showRefused(
  accountId: string,
  eventId: string,
  refused: RefusedArrivalCount,
): void {
  if (refused.count > 0) kept.set(keyOf(accountId, eventId), refused);
  else kept.delete(keyOf(accountId, eventId));
  for (const listener of listeners) listener();
}

/** The same on both door screens, so Got it on either clears it from both. */
export function useRefused(accountId: string | null, eventId: string): RefusedArrivalCount {
  return useSyncExternalStore(subscribe, () =>
    accountId == null ? NONE_REFUSED : refusedShown(accountId, eventId),
  );
}
