import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeptAttempt, SettledAttempt } from './unconfirmedSend.ts';

const PREFIX = 'sendAttempts.';
/** Per person, per event, on this device, until the outcome is known or sign-out (sc-203546). */
const keyOf = (accountId: string, eventId: string) => `${PREFIX}${accountId}.${eventId}`;

let turn: Promise<unknown> = Promise.resolve();

function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const mine = turn.then(change);
  turn = mine.catch(() => {});

  return mine;
}

function isKept(one: unknown): one is KeptAttempt {
  const kept = one as Partial<KeptAttempt> | null;

  return (
    typeof kept === 'object' &&
    kept != null &&
    typeof kept.request?.key === 'string' &&
    typeof kept.request.of === 'string' &&
    typeof kept.pressedAt === 'string' &&
    typeof kept.written?.message === 'string' &&
    typeof kept.check === 'object' &&
    Array.isArray(kept.channels) &&
    typeof kept.tries === 'number'
  );
}

async function read(key: string): Promise<KeptAttempt[]> {
  try {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]');

    return Array.isArray(value) ? value.filter(isKept) : [];
  } catch {
    return [];
  }
}

async function change(
  accountId: string,
  eventId: string,
  next: (was: readonly KeptAttempt[]) => KeptAttempt[],
): Promise<void> {
  const key = keyOf(accountId, eventId);
  const kept = next(await read(key));
  await (
    kept.length === 0
      ? AsyncStorage.removeItem(key)
      : AsyncStorage.setItem(key, JSON.stringify(kept))
  ).catch(() => {});
}

/** Newest first; keeping one again replaces it where it is. */
export function keepAttempt(accountId: string, eventId: string, one: KeptAttempt): Promise<void> {
  return inTurn(() =>
    change(accountId, eventId, (was) =>
      was.some((kept) => kept.request.key === one.request.key)
        ? was.map((kept) => (kept.request.key === one.request.key ? one : kept))
        : [one, ...was],
    ),
  );
}

/** A lookup that could not tell; nothing comes back that sign-out or an outcome took away meanwhile. */
export function triedAttempt(
  accountId: string,
  eventId: string,
  key: string,
  tries: number,
): Promise<void> {
  return inTurn(() =>
    change(accountId, eventId, (was) =>
      was.map((kept) => (kept.request.key === key ? { ...kept, tries } : kept)),
    ),
  );
}

export function keptAttempts(accountId: string, eventId: string): Promise<KeptAttempt[]> {
  return inTurn(() => read(keyOf(accountId, eventId)));
}

/** At sign-out. One Soirely accepted is still in the event's list. */
export function forgetAttempts(): Promise<void> {
  return inTurn(async () => {
    const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
    const kept = keys.filter((key) => key.startsWith(PREFIX));
    if (kept.length > 0) await AsyncStorage.multiRemove(kept).catch(() => {});
  });
}

type Told = (settled: SettledAttempt) => void;
const watching = new Map<string, Set<Told>>();

/** Tells of each attempt whose outcome another page learns, as one left before its answer still does. */
export function watchAttempts(accountId: string, eventId: string, told: Told): () => void {
  const key = keyOf(accountId, eventId);
  const here = watching.get(key) ?? new Set();
  watching.set(key, here.add(told));

  return () => {
    here.delete(told);
    if (here.size === 0 && watching.get(key) === here) watching.delete(key);
  };
}

/** Its outcome is known. Told once it is off the device, so a page that read it before hears, and one that reads after never has it. */
export function settleAttempt(
  accountId: string,
  eventId: string,
  settled: SettledAttempt,
): Promise<void> {
  const { key } = settled.request;

  return inTurn(async () => {
    await change(accountId, eventId, (was) => was.filter((kept) => kept.request.key !== key));
    for (const told of [...(watching.get(keyOf(accountId, eventId)) ?? [])]) told(settled);
  });
}
