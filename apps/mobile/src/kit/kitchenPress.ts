import AsyncStorage from '@react-native-async-storage/async-storage';

/** A press of Give final numbers…: its Idempotency-Key, and the newest copy listed as it was pressed. */
export interface KitchenPress {
  key: string;
  after: string | null;
}

const PREFIX = 'kitchenPress.';
const keyOf = (accountId: string, eventId: string) => `${PREFIX}${accountId}.${eventId}`;

function pressOf(value: unknown): KitchenPress | null {
  if (typeof value !== 'object' || value == null) return null;
  const { key, after } = value as Partial<KitchenPress>;

  return typeof key === 'string' ? { key, after: typeof after === 'string' ? after : null } : null;
}

/** On this device until its outcome is known or sign-out, so the app closed meanwhile asks before it gives again (sc-209019). */
export async function keepPress(
  accountId: string,
  eventId: string,
  press: KitchenPress,
): Promise<void> {
  await AsyncStorage.setItem(keyOf(accountId, eventId), JSON.stringify(press)).catch(() => {});
}

export async function keptPress(accountId: string, eventId: string): Promise<KitchenPress | null> {
  try {
    return pressOf(JSON.parse((await AsyncStorage.getItem(keyOf(accountId, eventId))) ?? 'null'));
  } catch {
    return null;
  }
}

/** Only that press: a later one is still unresolved. */
export async function forgetPress(accountId: string, eventId: string, key: string): Promise<void> {
  if ((await keptPress(accountId, eventId))?.key !== key) return;
  await AsyncStorage.removeItem(keyOf(accountId, eventId)).catch(() => {});
}

/** At sign-out. */
export async function forgetPresses(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  const kept = keys.filter((key) => key.startsWith(PREFIX));
  if (kept.length > 0) await AsyncStorage.multiRemove(kept).catch(() => {});
}
