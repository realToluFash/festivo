import AsyncStorage from '@react-native-async-storage/async-storage';
import { type CheckIn, asCheckIn } from '@soirely/api-client';

import type { WaitingArrival } from './doorScan.ts';
import { showUnsynced } from './doorUnsynced.ts';

/** The door's list as last downloaded, kept on this device so the scanner works with no connection (sc-1301). It holds digests, never codes. */
export interface KeptList {
  checkIn: CheckIn;
  savedAt: string;
}

const listKey = (eventId: string) => `door.list.${eventId}`;
const waitingKey = (accountId: string, eventId: string) => `door.waiting.${accountId}.${eventId}`;
/** Outside `door.`, which signing out clears: the warning waits for the account that earned it. */
const unsyncedKey = (accountId: string, eventId: string) => `doorUnsynced.${accountId}.${eventId}`;

let turn: Promise<unknown> = Promise.resolve();

/** One change at a time: both door screens retire the same arrivals at one refusal, and would count them twice or not at all. */
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const mine = turn.then(change);
  turn = mine.catch(() => {});
  return mine;
}

function parsed(raw: string | null): unknown {
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function keepList(eventId: string, kept: KeptList): Promise<void> {
  return inTurn(() => AsyncStorage.setItem(listKey(eventId), JSON.stringify(kept)).catch(() => {}));
}

export async function keptList(eventId: string): Promise<KeptList | null> {
  const value = parsed(await AsyncStorage.getItem(listKey(eventId)).catch(() => null)) as {
    checkIn?: unknown;
    savedAt?: unknown;
  } | null;
  const list = value?.checkIn;
  const checkIn =
    typeof list === 'object' && list != null ? asCheckIn({ ...list, checkIn: list }) : null;

  return checkIn == null || typeof value?.savedAt !== 'string'
    ? null
    : { checkIn, savedAt: value.savedAt };
}

export function forgetList(eventId: string): Promise<void> {
  return inTurn(() => AsyncStorage.removeItem(listKey(eventId)).catch(() => {}));
}

async function readWaiting(accountId: string, eventId: string): Promise<WaitingArrival[]> {
  const value = parsed(
    await AsyncStorage.getItem(waitingKey(accountId, eventId)).catch(() => null),
  );

  return Array.isArray(value)
    ? value.filter(
        (one): one is WaitingArrival =>
          typeof one === 'object' &&
          one != null &&
          typeof (one as WaitingArrival).guestId === 'string' &&
          typeof (one as WaitingArrival).at === 'string',
      )
    : [];
}

async function writeWaiting(
  accountId: string,
  eventId: string,
  waiting: readonly WaitingArrival[],
): Promise<void> {
  await AsyncStorage.setItem(waitingKey(accountId, eventId), JSON.stringify(waiting)).catch(
    () => {},
  );
}

export function keepWaiting(
  accountId: string,
  eventId: string,
  waiting: readonly WaitingArrival[],
): Promise<void> {
  return inTurn(() => writeWaiting(accountId, eventId, waiting));
}

export function keptWaiting(accountId: string, eventId: string): Promise<WaitingArrival[]> {
  return inTurn(() => readWaiting(accountId, eventId));
}

/** The API answered for this arrival, so a refusal that follows no longer counts it (sc-203584). */
export function settleWaiting(
  accountId: string,
  eventId: string,
  answered: WaitingArrival,
): Promise<void> {
  return inTurn(async () => {
    const waiting = await readWaiting(accountId, eventId);
    const left = waiting.filter(
      (one) => one.guestId !== answered.guestId || one.at !== answered.at,
    );
    if (left.length < waiting.length) await writeWaiting(accountId, eventId, left);
  });
}

/** The API refused the event: its list and waiting arrivals leave this device, and only how many had no answer stays (sc-203584). */
export function retireDoor(accountId: string, eventId: string): Promise<void> {
  return inTurn(async () => {
    const waiting = await readWaiting(accountId, eventId);
    const before = Number(
      await AsyncStorage.getItem(unsyncedKey(accountId, eventId)).catch(() => null),
    );
    const count = (Number.isInteger(before) && before > 0 ? before : 0) + waiting.length;
    if (waiting.length > 0) {
      // Both in one write: stopped between two, the app would count these again at the next refusal.
      await AsyncStorage.multiSet([
        [unsyncedKey(accountId, eventId), String(count)],
        [waitingKey(accountId, eventId), '[]'],
      ]).catch(() => {});
    }
    await AsyncStorage.multiRemove([listKey(eventId), waitingKey(accountId, eventId)]).catch(
      () => {},
    );
    showUnsynced(accountId, eventId, count);
  });
}

export function forgetUnsynced(accountId: string, eventId: string): Promise<void> {
  return inTurn(() => AsyncStorage.removeItem(unsyncedKey(accountId, eventId)).catch(() => {}));
}

/** On sign-out: the next person on this device neither reads this list nor sends these arrivals under their own name. */
export function forgetDoor(): Promise<void> {
  return inTurn(async () => {
    const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
    const door = keys.filter((key) => key.startsWith('door.'));
    if (door.length > 0) await AsyncStorage.multiRemove(door).catch(() => {});
  });
}
