import { type Conversation, readConversation } from '@soirely/domain';

const PREFIX = 'soirely:assistant:';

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
