import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Conversation } from '@soirely/domain';
import { randomUUID } from 'expo-crypto';

import { isConversationKey } from './assistantTalk.ts';
import { type Kept, assistantTalks, readKept } from './assistantTalks.ts';

/** Kept per person, per event, on this device, until sign-out or Start again; never synced. */
export async function keptConversation(key: string): Promise<Conversation | null> {
  const raw = await AsyncStorage.getItem(key).catch(() => null);

  return readKept(raw);
}

function keepConversation(key: string, kept: Kept): void {
  void (
    kept.turns.length === 0 && kept.asking == null
      ? AsyncStorage.removeItem(key)
      : AsyncStorage.setItem(key, JSON.stringify(kept))
  ).catch(() => {});
}

export const talks = assistantTalks({ keep: keepConversation, fresh: randomUUID });

export async function forgetConversations(): Promise<void> {
  talks.forget();
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  const kept = keys.filter(isConversationKey);
  if (kept.length > 0) await AsyncStorage.multiRemove(kept).catch(() => {});
}
