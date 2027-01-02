import type {
  EventBudget,
  MeasurementSystem,
  Schedule,
  Seating,
  SeatingMove,
  SeatingPlan,
} from '@soirely/api-client';
import { useSyncExternalStore } from 'react';
import type { BudgetCard } from './budgetAssist.ts';
import type { FloorCard, SeatCard } from '@soirely/domain';

/** What Seating lends the assistant's card: its plan to take an answer, and sc-4013's message with Undo. */
export interface SeatingBridge {
  take: (seating: Seating) => void;
  seated: (words: string, moves: SeatingMove[], undone: () => void) => void;
  /** A floor plan's items added (sc-3996), with Undo for 10 s; `gone` once it can no longer be pressed. */
  added: (words: string, undo: () => Promise<void>, gone: () => void) => void;
  undone: () => void;
  refuse: (words: string) => void;
  clear: () => void;
}

/** What Schedule lends the assistant's card: the schedule an Accept or an Undo answered with, shown on the page at once. */
export interface ScheduleBridge {
  take: (schedule: Schedule) => void;
}

/** What Budget lends the assistant's card: a read of the budget after an Accept or an Undo, as the reader's own change. */
export interface BudgetBridge {
  reload: () => Promise<void>;
}

/** What the panel lends Budget's banner: the draft's Accept all and Discard (sc-108). */
export interface DraftActs {
  accept: () => void;
  discard: () => void;
}

/** What an event's area shares with the assistant's panel beside it. */
export interface AssistantShared {
  card: SeatCard | null;
  floor: FloorCard | null;
  plan: SeatingPlan | null;
  /** What the event measures its room in. */
  system: MeasurementSystem;
  bridge: SeatingBridge | null;
  schedule: Schedule | null;
  scheduleBridge: ScheduleBridge | null;
  budgetCard: BudgetCard | null;
  draftActs: DraftActs | null;
  budget: EventBudget | null;
  budgetBridge: BudgetBridge | null;
}

const NONE: AssistantShared = {
  card: null,
  floor: null,
  plan: null,
  system: 'metric',
  bridge: null,
  schedule: null,
  scheduleBridge: null,
  budgetCard: null,
  draftActs: null,
  budget: null,
  budgetBridge: null,
};
const shared = new Map<string, AssistantShared>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function change(eventId: string, next: Partial<AssistantShared>): void {
  const now = shared.get(eventId) ?? NONE;
  if (Object.entries(next).every(([key, value]) => now[key as keyof AssistantShared] === value))
    return;
  shared.set(eventId, { ...now, ...next });
  for (const listener of listeners) listener();
}

export function shareCard(eventId: string, card: SeatCard | null): void {
  change(eventId, { card });
}

export function shareFloor(eventId: string, floor: FloorCard | null): void {
  change(eventId, { floor });
}

export function sharePlan(eventId: string, plan: SeatingPlan | null): void {
  change(eventId, { plan });
}

export function shareSystem(eventId: string, system: MeasurementSystem): void {
  change(eventId, { system });
}

export function shareBridge(eventId: string, bridge: SeatingBridge | null): void {
  change(eventId, { bridge });
}

export function shareSchedule(eventId: string, schedule: Schedule | null): void {
  change(eventId, { schedule });
}

export function shareScheduleBridge(eventId: string, scheduleBridge: ScheduleBridge | null): void {
  change(eventId, { scheduleBridge });
}

export function shareBudgetCard(eventId: string, budgetCard: BudgetCard | null): void {
  change(eventId, { budgetCard });
}

export function shareDraftActs(eventId: string, draftActs: DraftActs | null): void {
  change(eventId, { draftActs });
}

export function shareBudget(eventId: string, budget: EventBudget | null): void {
  change(eventId, { budget });
}

export function shareBudgetBridge(eventId: string, budgetBridge: BudgetBridge | null): void {
  change(eventId, { budgetBridge });
}

export function sharedNow(eventId: string): AssistantShared {
  return shared.get(eventId) ?? NONE;
}

export function useAssistantShared(eventId: string | null | undefined): AssistantShared {
  return useSyncExternalStore(
    subscribe,
    () => (eventId == null ? NONE : sharedNow(eventId)),
    () => NONE,
  );
}
