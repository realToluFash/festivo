import { useSyncExternalStore } from 'react';

import { say } from './GuestsWords.ts';

/** How many offline arrivals the API refused with guest_erased (sc-213108): none unless &refused= asks. */
const REFUSED = [0, 1, 2] as const;

/** &refused= between Check-in and the scanner: the warning as it stands, neither shown again nor said again. */
export const KEPT = 'kept';

export function refusedOf(asked: string | undefined): number | null {
  if (asked === KEPT) return null;
  return REFUSED.find((count) => String(count) === asked) ?? 0;
}

export function refusedArrivalsSaid(count: number): string {
  return `${say.refusedArrivals(count)}. ${say.refusedWhy(count)}`;
}

const store = { count: 0, listeners: new Set<() => void>() };

/** One count for both door screens, so Got it on either clears it from both. */
export function showRefused(count: number): void {
  store.count = count;
  store.listeners.forEach((listener) => listener());
}

export function refusedNow(): number {
  return store.count;
}

function hear(listener: () => void): () => void {
  store.listeners.add(listener);

  return () => {
    store.listeners.delete(listener);
  };
}

export function useRefusedArrivals(): number {
  return useSyncExternalStore(hear, refusedNow, refusedNow);
}
