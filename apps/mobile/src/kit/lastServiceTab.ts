import AsyncStorage from '@react-native-async-storage/async-storage';

import { type ServiceTabId, nightOf } from './serviceTabs.ts';

const LAST = 'soirely.serviceTab.';
const TABS: readonly string[] = ['next', 'floor', 'service', 'team'];

function keyOf(eventId: string, now: Date): string {
  return `${LAST}${eventId}.${nightOf(now)}`;
}

/** The tab last chosen in this event's service tonight on this device (sc-1361), or null before any. */
export async function lastServiceTab(
  eventId: string,
  now = new Date(),
): Promise<ServiceTabId | null> {
  const raw = await AsyncStorage.getItem(keyOf(eventId, now)).catch(() => null);

  return raw != null && TABS.includes(raw) ? (raw as ServiceTabId) : null;
}

export async function choseServiceTab(
  eventId: string,
  tab: ServiceTabId,
  now = new Date(),
): Promise<void> {
  await AsyncStorage.setItem(keyOf(eventId, now), tab).catch(() => undefined);
}
