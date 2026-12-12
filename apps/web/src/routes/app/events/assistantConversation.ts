import type { AssistantMessage } from '@soirely/api-client';
import { unitFormat } from '@soirely/domain';

const PREFIX = 'soirely:assistant:';

/** The API's limit on one conversation, its turns and tool turns counted (AssistantController MAX_MESSAGES). */
export const MAX_MESSAGES = 200;

export interface AssistantTurn {
  question: string;
  /** As the model wrote it, guest references and all, so it goes back to the chat unchanged. */
  answer: string;
  lookedAt: readonly string[];
  names: Readonly<Record<string, string>>;
}

export interface Conversation {
  sessionId: string;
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
  const raw = storage()?.getItem(keyOf(userId, eventId));
  if (raw != null) {
    try {
      const kept = JSON.parse(raw) as Conversation;
      if (typeof kept.sessionId === 'string' && Array.isArray(kept.turns)) return kept;
    } catch {
      // A conversation that does not read starts afresh, as Start again would.
    }
  }

  return freshConversation();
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

export function messagesOf(turns: readonly AssistantTurn[], question?: string): AssistantMessage[] {
  return [
    ...turns.flatMap((turn): AssistantMessage[] => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.answer },
    ]),
    ...(question == null ? [] : [{ role: 'user' as const, content: question }]),
  ];
}

export function isFull(turns: readonly AssistantTurn[]): boolean {
  return turns.length * 2 >= MAX_MESSAGES;
}

/** Retry-After in whole seconds (RFC 9110 §10.2.3), a date as much as a delay; none or unreadable is no wait. */
export function retryAfterMs(header: string | null | undefined, now = Date.now()): number {
  if (header == null || header.trim() === '') return 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);

  return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

/** Whole seconds in the locale's own short unit and spacing (CLDR via Intl), never a hard-coded "s". */
export function durationWords(seconds: number, locale: string): string {
  return unitFormat(locale, {
    unit: 'second',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  }).format(Math.floor(seconds));
}

export const WORKING_FROM_S = 3;
