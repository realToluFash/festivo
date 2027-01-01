import type { ServiceCourseItem, ServiceRead, ServiceTray } from '@soirely/api-client';
import { type ItemState, type TapRefusal, UNDO_MINUTES } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type StationView, stationView, stationsView } from '../../kit/kitchenStation.ts';
import {
  type PrintRecord,
  type PrintSettings,
  type Which,
  NO_RECORD,
  NO_SETTINGS,
  sent,
} from '../../kit/passPrinting.ts';
import { HOT, PASS, WEDDING } from '../serviceNext/nextEvening.ts';
import { AT, BISI, type Dish, PASTRY, TARIQ } from './stationEvening.ts';

export type Eta = 5 | 10 | 15 | null;
export const ETAS: readonly Eta[] = [5, 10, 15, null];

export type Reply = 'done' | 'taken' | 'lost' | 'out' | 'still' | 'fails';

interface Made {
  was: Pick<ServiceCourseItem, 'state' | 'readyIn' | 'changedAt' | 'changedBy' | 'preparingSince'>;
  to: 'ready' | 'preparing';
  at: string;
}

/** Pressed with no connection, and sent once there is one. What the dish is to be by then, or the press is turned down, is `expected`. */
type Kept = { dish: Dish; expected: ItemState } & (
  { does: 'mark'; to: 'ready' | 'preparing'; readyIn: Eta } | { does: 'undo'; made: Made }
);

export interface Refused {
  dish: Dish | null;
  line: TapRefusal;
}

export type Note =
  | { kind: 'offline'; what: 'runOut' | 'markAvailable' }
  | { kind: 'taken'; by: string; at: string }
  | { kind: 'ranOut'; by: string };

/** A Run out with no answer yet, or none that says how the dish stands. */
export type Stock = 'asked' | 'reading' | 'unconfirmed' | 'again';

export type Moved =
  | { kind: 'moved'; station: string }
  | { kind: 'asWell'; station: string; also: string }
  | { kind: 'picked'; station: string };

export interface Now {
  at: string;
  event: string;
  you: string;
  server: readonly ServiceRead[];
  held: readonly ServiceRead[] | null;
  offlineSince: string | null;
  /** Where the floor lead has them, whatever this device has open. */
  assigned: readonly string[];
  stations: readonly string[];
  /** The trays here in the order the hands know: by time as the page opened, and the later ones under them. */
  order: readonly string[];
  choosing: Dish | null;
  made: Readonly<Partial<Record<Dish, Made>>>;
  kept: readonly Kept[];
  box: readonly Refused[];
  notes: Readonly<Partial<Record<Dish, Note>>>;
  question: { dish: Dish; asked: number } | null;
  stock: Readonly<Partial<Record<Dish, Stock>>>;
  replies: readonly Reply[];
  /** Everything sent to change something, so that what was not sent can be counted. */
  writes: readonly string[];
  moved: Moved | null;
  printing: PrintSettings;
  record: PrintRecord;
  which: Which;
}

const STATIONS = [PASS, HOT, PASTRY] as const;
export const stationNamed = (id: string) => STATIONS.find((one) => one.id === id)?.name ?? '';

const plain = ((key: string) => key) as unknown as TFunction;

export const readsOf = (now: Pick<Now, 'server' | 'held'>) => now.held ?? now.server;

function asRead(now: Now, t: TFunction): StationView {
  const stations = now.stations.map((id) => ({ id, name: stationNamed(id) }));
  const [reads, clock] = [readsOf(now), new Date(now.at)];

  return stations.length > 1
    ? stationsView(stations, reads, clock, t, PASS.id)
    : stationView(stations[0]?.id ?? '', reads, clock, t, PASS.id);
}

export function viewOf(now: Now, t: TFunction): StationView {
  const view = asRead(now, t);
  const place = new Map(now.order.map((id, index) => [id, index]));
  const last = now.order.length;
  const placeOf = ({ tray }: StationView['here'][number]) =>
    (tray.paused ? last + 1 : 0) + (place.get(tray.id) ?? last);

  return { ...view, here: [...view.here].sort((a, b) => placeOf(a) - placeOf(b)) };
}

/** A tray that has just come, or carried on, goes under those already being dished; one that is paused has no place to keep. */
export function settled(now: Now): Now {
  const going = asRead(now, plain)
    .here.filter(({ tray }) => !tray.paused)
    .map(({ tray }) => tray.id);
  const order = [
    ...now.order.filter((id) => going.includes(id)),
    ...going.filter((id) => !now.order.includes(id)),
  ];

  return order.join() === now.order.join() ? now : { ...now, order };
}

export interface Opening {
  at: string;
  event?: string;
  you?: string;
  stations?: readonly string[];
  server: readonly ServiceRead[];
}

export const begun = ({
  at,
  event = WEDDING,
  you = BISI,
  stations = [AT.hot],
  server,
}: Opening): Now =>
  settled({
    at,
    event,
    you,
    server,
    held: null,
    offlineSince: null,
    assigned: stations,
    stations,
    order: [],
    choosing: null,
    made: {},
    kept: [],
    box: [],
    notes: {},
    question: null,
    stock: {},
    replies: [],
    writes: [],
    moved: null,
    printing: NO_SETTINGS,
    record: NO_RECORD,
    which: 'unprinted',
  });

type Change = (reads: readonly ServiceRead[]) => ServiceRead[];

export const itemChanged =
  (dish: Dish, change: (item: ServiceCourseItem) => Partial<ServiceCourseItem>): Change =>
  (reads) =>
    reads.map((read) => ({
      ...read,
      items: read.items.map((item) => (item.key === dish ? { ...item, ...change(item) } : item)),
    }));

export const trayChanged =
  (id: string, change: (tray: ServiceTray) => Partial<ServiceTray>): Change =>
  (reads) =>
    reads.map((read) => ({
      ...read,
      trays: read.trays.map((tray) => (tray.id === id ? { ...tray, ...change(tray) } : tray)),
    }));

export const itemOf = (reads: readonly ServiceRead[], dish: Dish) =>
  reads.flatMap((read) => read.items).find((one) => one.key === dish) ?? null;

export function without<T>(all: Readonly<Partial<Record<Dish, T>>>, dish: Dish) {
  const left = { ...all };
  delete left[dish];

  return left;
}

export const elsewhere = (now: Now, change: Change): Now =>
  settled({ ...now, server: change(now.server) });

const here = (now: Now, change: Change): Now =>
  now.held == null
    ? settled({ ...now, server: change(now.server) })
    : settled({ ...now, held: change(now.held) });

export const stated =
  (to: 'ready' | 'preparing', readyIn: Eta, at: string, by: string) =>
  (item: ServiceCourseItem): Partial<ServiceCourseItem> => ({
    id: item.id ?? `item.${item.key}`,
    state: to,
    readyIn: to === 'preparing' ? readyIn : null,
    changedAt: at,
    changedBy: by,
    preparingSince:
      to === 'ready' ? null : item.state === 'preparing' ? (item.preparingSince ?? at) : at,
  });

const stillNeeds = (now: Now, dish: Dish): number =>
  stationsView(
    STATIONS.map(({ id, name }) => ({ id, name })),
    now.server,
    new Date(now.at),
    plain,
    null,
  ).left.find((line) => line.key === dish)?.toDish ?? 0;

export const ranOut = (now: Now, dish: Dish, by: string, at = now.at): Change => {
  const waiting = stillNeeds(now, dish);

  return itemChanged(dish, (item) => ({
    id: item.id ?? `item.${dish}`,
    state: 'runOut',
    readyIn: null,
    preparingSince: null,
    changedAt: at,
    changedBy: by,
    runOut: { at, by, availableAt: null, availableBy: null },
    waiting,
  }));
};

export const isLinked = (now: Now, dish: Dish) => now.box.some((one) => one.dish === dish);

/** Whether the dish takes a mark: not while a refusal stands in its place, nor while nobody knows how it stands. */
export const takesMarks = (now: Now, dish: Dish) =>
  !isLinked(now, dish) && now.stock[dish] == null && itemOf(readsOf(now), dish)?.state !== 'runOut';

export function openTimes(now: Now, dish: Dish): Now {
  return takesMarks(now, dish) && itemOf(readsOf(now), dish)?.state === 'ready'
    ? { ...now, choosing: dish }
    : now;
}

/** Ready, or Preparing with a time or none. Ready on a dish that is ready only puts its times away. What was just marked changes nothing when marked again, or its Undo would have nothing to go back to. */
export function mark(now: Now, dish: Dish, to: 'ready' | 'preparing', readyIn: Eta = null): Now {
  const item = itemOf(readsOf(now), dish);
  if (item == null || !takesMarks(now, dish)) return now;
  if (to === 'ready' && item.state === 'ready') return { ...now, choosing: null };
  const again = item.state === to && item.readyIn === readyIn;
  if (again && (undoOf(now, dish) != null || now.kept.some((one) => one.dish === dish))) return now;
  const { state, changedAt, changedBy, preparingSince } = item;
  const made: Made = {
    was: { state, readyIn: item.readyIn, changedAt, changedBy, preparingSince },
    to,
    at: now.at,
  };
  const next = here(
    {
      ...now,
      choosing: null,
      made: { ...now.made, [dish]: made },
      notes: without(now.notes, dish),
    },
    itemChanged(dish, stated(to, readyIn, now.at, now.you)),
  );

  return now.held == null
    ? { ...next, writes: [...now.writes, `mark.${dish}.${to}`] }
    : { ...next, kept: [...now.kept, { does: 'mark', dish, to, readyIn, expected: state }] };
}

export const inTime = (made: Made, at: string) =>
  Date.parse(at) - Date.parse(made.at) < UNDO_MINUTES * 60_000;

export function undoOf(now: Now, dish: Dish): Made | null {
  const made = now.made[dish];
  const item = itemOf(readsOf(now), dish);

  return made != null && takesMarks(now, dish) && item?.state === made.to && inTime(made, now.at)
    ? made
    : null;
}

export function undo(now: Now, dish: Dish): Now {
  const made = undoOf(now, dish);
  if (made == null) return now;
  const next = here(
    { ...now, made: without(now.made, dish) },
    itemChanged(dish, () => ({ ...made.was })),
  );
  if (now.held == null) return { ...next, writes: [...now.writes, `undo.${dish}`] };
  const last = now.kept.findLastIndex((one) => one.dish === dish);

  return {
    ...next,
    kept:
      last < 0
        ? [...now.kept, { does: 'undo', dish, made, expected: made.to }]
        : now.kept.filter((_, index) => index !== last),
  };
}

export function askRunOut(now: Now, dish: Dish): Now {
  if (!takesMarks(now, dish)) return now;
  const put = { ...now, choosing: null, notes: without(now.notes, dish) };
  if (now.held != null)
    return { ...put, notes: { ...put.notes, [dish]: { kind: 'offline', what: 'runOut' } } };

  return { ...put, question: { dish, asked: (now.question?.asked ?? 0) + 1 } };
}

export const keepDish = (now: Now): Now => ({ ...now, question: null });

export function runOut(now: Now): Now {
  const { question } = now;
  if (question == null) return now;
  const { dish } = question;
  if (now.stock[dish] != null) return { ...now, question: null };
  if (now.held != null) return askRunOut({ ...now, question: null }, dish);

  return {
    ...now,
    question: null,
    stock: { ...now.stock, [dish]: 'asked' },
    writes: [...now.writes, `runOut.${dish}`],
  };
}

const known = (now: Now, dish: Dish): Now => ({
  ...now,
  stock: without(now.stock, dish),
  made: without(now.made, dish),
});

/** What comes back for a Run out, or for the read of a dish after none did. */
export function answered(now: Now, dish: Dish): Now {
  const stock = now.stock[dish];
  if (stock == null || stock === 'unconfirmed') return now;
  const [reply = 'done', ...replies] = now.replies;
  const next = { ...now, replies };
  const out = itemOf(now.server, dish)?.runOut;
  if (stock === 'asked') {
    if (out != null || reply === 'taken') {
      const first = { by: out?.by ?? TARIQ, at: out?.at ?? now.at };

      return {
        ...known(elsewhere(next, out == null ? ranOut(now, dish, first.by, first.at) : same), dish),
        notes: { ...now.notes, [dish]: { kind: 'taken', ...first } },
      };
    }
    if (reply === 'lost') return { ...next, stock: { ...now.stock, [dish]: 'reading' } };

    return known(elsewhere(next, ranOut(now, dish, now.you)), dish);
  }
  if (now.held != null || reply === 'fails')
    return { ...next, stock: { ...now.stock, [dish]: 'unconfirmed' } };

  return known(
    reply === 'out' && out == null ? elsewhere(next, ranOut(now, dish, now.you)) : next,
    dish,
  );
}

const same: Change = (reads) => [...reads];

export const checkAgain = (now: Now, dish: Dish): Now =>
  now.stock[dish] === 'unconfirmed' ? { ...now, stock: { ...now.stock, [dish]: 'again' } } : now;

export const readAfresh = (now: Now): Now =>
  now.held != null
    ? now
    : {
        ...now,
        stock: Object.fromEntries(
          Object.entries(now.stock).filter(([, stock]) => stock === 'asked' || stock === 'reading'),
        ),
      };

export function markAvailable(now: Now, dish: Dish): Now {
  if (isLinked(now, dish)) return now;
  if (now.held != null)
    return { ...now, notes: { ...now.notes, [dish]: { kind: 'offline', what: 'markAvailable' } } };

  return {
    ...elsewhere(
      { ...now, notes: without(now.notes, dish), made: without(now.made, dish) },
      itemChanged(dish, (item) => ({
        ...stated('ready', null, now.at, now.you)(item),
        runOut: null,
        waiting: 0,
      })),
    ),
    writes: [...now.writes, `available.${dish}`],
  };
}

export const putAway = (now: Now, dish: Dish): Now => ({
  ...now,
  notes: without(now.notes, dish),
});

export const gotIt = (now: Now): Now => ({ ...now, box: [] });

export const closeMoved = (now: Now): Now => ({ ...now, moved: null });

export function openStation(now: Now, id: string): Now {
  const unknown = Object.fromEntries(
    Object.entries(now.stock).map(([dish, stock]) => [
      dish,
      stock === 'unconfirmed' ? 'again' : stock,
    ]),
  );

  return settled({
    ...now,
    stations: [id],
    order: [],
    choosing: null,
    question: null,
    notes: {},
    stock: unknown,
    moved: { kind: 'picked', station: stationNamed(id) },
  });
}

export function passes(now: Now, at: string): Now {
  const over = Object.values(now.made).some((made) => !inTime(made, at));
  if (!over && at.slice(0, 16) === now.at.slice(0, 16)) return now;

  return {
    ...now,
    at,
    made: Object.fromEntries(Object.entries(now.made).filter(([, made]) => inTime(made, at))),
  };
}

export const printed = (now: Now, trays: readonly string[]): Now => ({
  ...now,
  record: sent(now.record, trays, now.at),
});
