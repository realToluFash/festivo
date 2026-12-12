import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Conversation, readConversation } from '@soirely/domain';

import { conversationKey, isConversationKey } from './assistantTalk.ts';

/** Kept per person, per event, on this device, until sign-out or Start again; never synced. */
export async function keptConversation(
  userId: string,
  eventId: string,
): Promise<Conversation | null> {
  const raw = await AsyncStorage.getItem(conversationKey(userId, eventId)).catch(() => null);

  return readConversation(raw);
}

export async function keepConversation(
  userId: string,
  eventId: string,
  conversation: Conversation,
): Promise<void> {
  const key = conversationKey(userId, eventId);
  await (
    conversation.turns.length === 0
      ? AsyncStorage.removeItem(key)
      : AsyncStorage.setItem(key, JSON.stringify(conversation))
  ).catch(() => {});
}

export async function forgetConversations(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  const kept = keys.filter(isConversationKey);
  if (kept.length > 0) await AsyncStorage.multiRemove(kept).catch(() => {});
}
