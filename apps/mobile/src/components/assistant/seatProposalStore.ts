import { useSyncExternalStore } from 'react';
import type { Seating, SeatingPlan } from '@soirely/api-client';
import type { SeatCard } from '@soirely/domain';

/** What Seating lends the assistant's seat card (sc-147449): the plan on screen, live, its offline state, and the way to show a write's own plan. */
export interface SeatingLink {
  plan: SeatingPlan | null;
  offline: boolean;
  adopt: (seating: Seating) => void;
}

export interface SeatProposalShared {
  seating: SeatingLink | null;
  /** The card the assistant holds, so Seating draws its proposed chairs, the bar and the banner. */
  card: SeatCard | null;
}

const NONE: SeatProposalShared = { seating: null, card: null };
const shared = new Map<string, SeatProposalShared>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function change(eventId: string, next: Partial<SeatProposalShared>): void {
  const now = shared.get(eventId) ?? NONE;
  if (Object.entries(next).every(([key, value]) => now[key as keyof SeatProposalShared] === value))
    return;
  shared.set(eventId, { ...now, ...next });
  for (const listener of listeners) listener();
}

export function shareSeating(eventId: string, seating: SeatingLink | null): void {
  change(eventId, { seating });
}

export function shareSeatCard(eventId: string, card: SeatCard | null): void {
  change(eventId, { card });
}

export function sharedSeatsNow(eventId: string): SeatProposalShared {
  return shared.get(eventId) ?? NONE;
}

export function useSeatProposalShared(eventId: string | null | undefined): SeatProposalShared {
  return useSyncExternalStore(
    subscribe,
    () => (eventId == null ? NONE : sharedSeatsNow(eventId)),
    () => NONE,
  );
}
