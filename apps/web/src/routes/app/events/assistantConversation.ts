import {
  type AssistantTurn as TalkTurn,
  type Conversation as TalkConversation,
  readConversation,
  type SeatCard,
  type FloorCard,
} from '@soirely/domain';
import { type MessageCard, type CostCard } from '@soirely/api-client';
import type { BudgetCard } from './budgetAssist.ts';
import type { RunCard } from './runningOrder.ts';

const PREFIX = 'soirely:assistant:';

export interface AssistantTurn extends TalkTurn {
  /** A seating proposal the turn delivered (sc-3993), kept with the conversation on this device. */
  seats?: SeatCard;
  /** A drafted message (sc-3994), kept with the conversation on this device. */
  message?: MessageCard;
  /** A running order the turn delivered (sc-3995), kept the same way. */
  run?: RunCard;
  /** A budget draft (sc-108), kept the same way. */
  budget?: BudgetCard;
  /** sc-86's answer to a cost question (sc-108), as it came back. */
  cost?: CostCard;
  /** The room a floor plan proposed (sc-3996), kept the same way; null on a turn that was stopped first. */
  floor?: FloorCard | null;
}

export interface Conversation extends TalkConversation {
  turns: readonly AssistantTurn[];
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyOf(userId: string, eventId: string): string {
  return `${PREFIX}${userId}:${eventId}`;
}

export function freshConversation(): Conversation {
  return { sessionId: crypto.randomUUID(), turns: [] };
}

/** Kept per person, per event, on this device, until sign-out or Start again; never synced. */
export function keptConversation(userId: string, eventId: string): Conversation {
  return (
    readConversation(storage()?.getItem(keyOf(userId, eventId)) ?? null) ?? freshConversation()
  );
}

export function keepConversation(
  userId: string,
  eventId: string,
  conversation: Conversation,
): void {
  const store = storage();
  if (store == null) return;
  try {
    if (conversation.turns.length === 0) store.removeItem(keyOf(userId, eventId));
    else store.setItem(keyOf(userId, eventId), JSON.stringify(conversation));
  } catch {
    // A full store keeps the conversation for this page only.
  }
}

export function forgetConversations(): void {
  const store = storage();
  if (store == null) return;
  const keys = Array.from({ length: store.length }, (_, at) => store.key(at));
  for (const key of keys) if (key?.startsWith(PREFIX) === true) store.removeItem(key);
}
