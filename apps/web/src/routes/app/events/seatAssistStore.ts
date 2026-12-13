import type { Seating, SeatingMove, SeatingPlan } from '@soirely/api-client';
import { useSyncExternalStore } from 'react';
import type { SeatCard } from './seatAssist.ts';

/** What Seating lends the assistant's card: its plan to take an answer, and sc-4013's message with Undo. */
export interface SeatingBridge {
  take: (seating: Seating) => void;
  seated: (words: string, moves: SeatingMove[], undone: () => void) => void;
  clear: () => void;
}

export interface SeatAssistShared {
  card: SeatCard | null;
  plan: SeatingPlan | null;
  bridge: SeatingBridge | null;
}

const NONE: SeatAssistShared = { card: null, plan: null, bridge: null };
const shared = new Map<string, SeatAssistShared>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function change(eventId: string, next: Partial<SeatAssistShared>): void {
  const now = shared.get(eventId) ?? NONE;
  if (Object.entries(next).every(([key, value]) => now[key as keyof SeatAssistShared] === value))
    return;
  shared.set(eventId, { ...now, ...next });
  for (const listener of listeners) listener();
}

export function shareCard(eventId: string, card: SeatCard | null): void {
  change(eventId, { card });
}

export function sharePlan(eventId: string, plan: SeatingPlan | null): void {
  change(eventId, { plan });
}

export function shareBridge(eventId: string, bridge: SeatingBridge | null): void {
  change(eventId, { bridge });
}

export function sharedNow(eventId: string): SeatAssistShared {
  return shared.get(eventId) ?? NONE;
}

export function useSeatAssistShared(eventId: string | null | undefined): SeatAssistShared {
  return useSyncExternalStore(
    subscribe,
    () => (eventId == null ? NONE : sharedNow(eventId)),
    () => NONE,
  );
}
