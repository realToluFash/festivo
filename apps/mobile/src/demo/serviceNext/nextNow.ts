import {
  type FloorRead,
  type HeldChoice,
  type ItemMark,
  type NextAsk,
  type NextHeld,
  type NextPlate,
  type NextStop,
  type NextTray,
  type NextView,
  PLATES_PER_TRIP,
  type SentBackReason,
  type ServicePlateRead,
  type ServiceTableRead,
  UNDO_MINUTES,
  hasFlags,
  nextView,
  servedByAll,
  unsettled,
} from '@soirely/domain';

import { type Step, type Tap, type Turn, floorAfter, platesIn } from './nextSteps.ts';

export type Done =
  | { kind: 'start' | 'takeToTable'; table: string }
  | { kind: 'mark'; item: string; mark: 'on' | 'notOn'; plate: string }
  | { kind: 'bringAfter'; item: string; plate: string }
  | { kind: 'takeOff' | 'tick'; plate: string }
  | { kind: 'sendBack'; plate: string; reason: SentBackReason }
  | { kind: 'check' | 'allServed' | 'pauseTray' | 'carryOn' }
  | { kind: 'choice'; choice: HeldChoice; plate: string };

export type Refusal =
  | { kind: 'start' }
  | { kind: 'tick'; plate: string }
  | { kind: 'request'; request: string }
  | { kind: 'answer'; guest: string };

export interface Late {
  guest: string;
  table: string;
  seat: number | string;
  name: string | null;
  item: string;
  with: string | null;
}

export interface OpenAsk {
  key: string;
  table: string;
  courseId: string;
  item: string;
  /** Who was still to answer as it opened: a guest the floor lead chose for since keeps their place in it. */
  guests: readonly string[];
  late: Readonly<Record<string, Late>>;
  opened: NextAsk;
}

export interface Now {
  before: FloorRead;
  steps: readonly Step[];
  at: string;
  offlineSince: string | null;
  kept: readonly number[];
  /** The tray the waiter says is down, kept on this device alone. */
  down: string | null;
  failed: boolean;
  order: Readonly<Record<string, readonly string[]>>;
  opened: string | null;
  refused: Refusal | null;
  undo: { step: number; done: Done; until: string } | null;
  servedAt: string | null;
  sendingBack: string | null;
  declining: { request: string; reason: string; wrong: boolean } | null;
  takenFirst: string | null;
  beaten: readonly string[];
  ask: OpenAsk | null;
  told: Late | null;
  /** How often what can be pressed in the tray's place has changed: a touch from before counts for nothing. */
  changes: number;
  asked: number;
  moves: number;
  /** How often the Undo line has gone, and left its room to what it stood over. */
  gone: number;
}

export function begun(before: FloorRead, at: string): Now {
  return {
    before,
    steps: [],
    at,
    offlineSince: null,
    kept: [],
    down: null,
    failed: false,
    order: {},
    opened: null,
    refused: null,
    undo: null,
    servedAt: null,
    sendingBack: null,
    declining: null,
    takenFirst: null,
    beaten: [],
    ask: null,
    told: null,
    changes: 0,
    asked: 0,
    moves: 0,
    gone: 0,
  };
}

const views = new WeakMap<readonly Step[], { before: FloorRead; floor: FloorRead }>();

export function floorNow(now: Pick<Now, 'before' | 'steps'>): FloorRead {
  const known = views.get(now.steps);
  if (known?.before === now.before) return known.floor;
  const floor = floorAfter(now.before, now.steps);
  views.set(now.steps, { before: now.before, floor });

  return floor;
}

export const viewNow = (now: Now): NextView => nextView(floorNow(now), 'en-GB');

export type Leg = 'filling' | 'checked' | 'onItsWay' | 'down';

export function legOf(now: Pick<Now, 'down'>, tray: NextTray): Leg {
  if (tray.stage === 'route') return 'filling';
  if (tray.stage === 'checked') return 'checked';
  const served = tray.plates.some((one) => one.plate.stage === 'served');

  return served || now.down === tray.tray.id ? 'down' : 'onItsWay';
}

export const itemsAt = (stop: NextStop) =>
  stop.rows.flatMap((row) => row.items.filter((item) => !item.toFollow));

/** Null where there is nothing to mark: such a stop never folds. */
export function settledAt(stop: NextStop): boolean | null {
  const items = itemsAt(stop);

  return items.length === 0
    ? null
    : items.every((item) => item.mark === 'on' || item.mark === 'bringAfter');
}

const leftOf = (stop: NextStop, plate: string) =>
  stop.rows.some(
    (row) =>
      row.plate.plate.id === plate &&
      row.items.some((item) => !item.toFollow && item.mark !== 'on' && item.mark !== 'bringAfter'),
  );

function orderOf(stop: NextStop): string[] {
  const plates = stop.rows.map((row) => row.plate.plate.id);

  return [
    ...plates.filter((plate) => leftOf(stop, plate)),
    ...plates.filter((plate) => !leftOf(stop, plate)),
  ];
}

export function rowsIn(now: Pick<Now, 'order'>, stop: NextStop): NextStop['rows'] {
  const order = now.order[stop.id] ?? [];
  const place = (plate: string) => {
    const found = order.indexOf(plate);

    return found < 0 ? order.length : found;
  };

  return [...stop.rows].sort((a, b) => place(a.plate.plate.id) - place(b.plate.plate.id));
}

const openStop = (tray: NextTray) => tray.stops.find((stop) => settledAt(stop) === false) ?? null;

const withOrder = (now: Now, stops: readonly NextStop[]): Now => ({
  ...now,
  order: { ...now.order, ...Object.fromEntries(stops.map((stop) => [stop.id, orderOf(stop)])) },
});

const moved = (now: Now): Now => ({ ...now, moves: now.moves + 1 });
const changed = (now: Now): Now => moved({ ...now, changes: now.changes + 1 });
const askedOn = (now: Now): Now => moved({ ...now, asked: now.asked + 1 });

const later = (at: string, minutes: number) =>
  new Date(Date.parse(at) + minutes * 60_000).toISOString();

const added = (now: Now, step: { tap: Tap } | { turn: Turn }): Now => ({
  ...now,
  steps: [...now.steps, { id: nextId(now), at: now.at, ...step }],
});

const nextId = (now: Now) => (now.steps.at(-1)?.id ?? 0) + 1;

function stepped(now: Now, tap: Tap, done: Done): Now {
  const id = nextId(now);

  return {
    ...added(now, { tap }),
    refused: null,
    sendingBack: null,
    kept: now.offlineSince == null ? now.kept : [...now.kept, id],
    undo: { step: id, done, until: later(now.at, UNDO_MINUTES) },
  };
}

function settled(was: Now, now: Now): Now {
  const before = viewNow(was).tray;
  const tray = viewNow(now).tray;
  if (before == null) return now;
  if (tray == null || tray.tray.id !== before.tray.id)
    return changed({
      ...now,
      servedAt: legOf(was, before) === 'down' ? before.table.key : null,
      failed: false,
      opened: null,
      order: {},
    });
  if (legOf(now, tray) !== 'filling' || legOf(was, before) !== 'filling')
    // All served goes, and a page at its end moves under the finger with it.
    return servedByAll(before.plates).length > 0 && servedByAll(tray.plates).length === 0
      ? changed(now)
      : now;
  const folds = tray.stops.filter((stop) => {
    const old = before.stops.find((one) => one.id === stop.id);

    return old != null && settledAt(stop) === true && settledAt(old) === false;
  });
  const failed = now.failed && unsettled(tray).length > 0;
  if (folds.length === 0) return { ...now, failed };
  const next = openStop(tray);
  const after = { ...now, failed, opened: null };

  return changed(next == null ? after : withOrder(after, [next]));
}

export function start(now: Now): Now {
  const { offer } = viewNow(now);
  if (offer == null) return now;
  if (now.offlineSince != null) return { ...now, refused: { kind: 'start' } };
  const tray = `tray-${nextId(now)}`;
  const step = nextId(now);
  const started = added(now, {
    turn: {
      kind: 'start',
      tray,
      table: offer.table.key,
      courseId: offer.courseId,
      plates: offer.plates.map((one) => one.plate.id),
    },
  });

  return changed(
    opens({
      ...started,
      refused: null,
      servedAt: null,
      failed: false,
      opened: null,
      order: {},
      down: null,
      undo: {
        step,
        done: { kind: 'start', table: offer.table.key },
        until: later(now.at, UNDO_MINUTES),
      },
    }),
  );
}

export function opens(now: Now): Now {
  const { tray } = viewNow(now);
  const stop = tray == null ? null : openStop(tray);

  return stop == null ? now : withOrder(now, [stop]);
}

const marking = (now: Now): NextTray | null => {
  const { tray } = viewNow(now);

  return tray == null || tray.tray.paused != null || legOf(now, tray) !== 'filling' ? null : tray;
};

/** A dish marked as it is already is no change: it waits for nothing and leaves the Undo that stands. */
const isMarked = (tray: NextTray, plate: string, item: string, as: ItemMark) =>
  tray.stops.some((stop) =>
    stop.rows.some(
      (row) =>
        row.plate.plate.id === plate &&
        row.items.some((one) => one.key === item && one.mark === as),
    ),
  );

export function mark(now: Now, plate: string, item: string, to: 'on' | 'notOn'): Now {
  const tray = marking(now);
  if (tray == null || isMarked(tray, plate, item, to)) return now;
  const tap: Tap = {
    kind: 'mark',
    tray: tray.tray.id,
    body: { plateId: plate, item, mark: to },
  };

  return settled(now, stepped(now, tap, { kind: 'mark', item, mark: to, plate }));
}

export function bringAfter(now: Now, plate: string, item: string): Now {
  const tray = marking(now);
  if (tray == null || isMarked(tray, plate, item, 'bringAfter')) return now;
  const tap: Tap = {
    kind: 'mark',
    tray: tray.tray.id,
    body: { plateId: plate, item, mark: 'bringAfter' },
  };

  return settled(now, stepped(now, tap, { kind: 'bringAfter', item, plate }));
}

export function takeOff(now: Now, plate: string): Now {
  const tray = marking(now);

  return tray == null
    ? now
    : settled(
        now,
        stepped(now, { kind: 'takeOff', tray: tray.tray.id, plate }, { kind: 'takeOff', plate }),
      );
}

export function openStopAt(now: Now, stop: NextStop): Now {
  return now.opened === stop.id
    ? { ...now, opened: null }
    : withOrder({ ...now, opened: stop.id }, [stop]);
}

export function check(now: Now): Now {
  const tray = marking(now);
  if (tray == null || tray.plates.length === 0) return now;
  if (unsettled(tray).length > 0)
    return changed(
      withOrder(
        { ...now, failed: true, opened: null, refused: null },
        tray.stops.filter((stop) => settledAt(stop) === false),
      ),
    );

  return changed({
    ...stepped(now, { kind: 'check', tray: tray.tray.id }, { kind: 'check' }),
    failed: false,
    opened: null,
  });
}

export function takeToTable(now: Now): Now {
  const { tray } = viewNow(now);
  if (tray == null || tray.tray.paused != null || legOf(now, tray) !== 'checked') return now;

  return changed({
    ...stepped(
      now,
      { kind: 'takeToTable', tray: tray.tray.id },
      { kind: 'takeToTable', table: tray.table.key },
    ),
    down: null,
  });
}

/** Nothing is sent: it says where the tray is, to this device alone. */
export function setDown(now: Now): Now {
  const { tray } = viewNow(now);
  if (tray == null || tray.tray.paused != null || legOf(now, tray) !== 'onItsWay') return now;

  return changed({ ...now, down: tray.tray.id, refused: null, sendingBack: null });
}

const serving = (now: Now): NextTray | null => {
  const { tray } = viewNow(now);

  return tray == null || tray.tray.paused != null || legOf(now, tray) !== 'down' ? null : tray;
};

export function tick(now: Now, plate: string): Now {
  const tray = serving(now);
  const on = tray?.plates.find((one) => one.plate.id === plate);
  if (tray == null || on?.plate.stage !== 'onItsWay') return now;
  if (now.offlineSince != null && hasFlags(on.guest))
    return { ...now, refused: { kind: 'tick', plate } };

  return settled(
    now,
    stepped(now, { kind: 'tick', tray: tray.tray.id, plate }, { kind: 'tick', plate }),
  );
}

export function allServed(now: Now): Now {
  const tray = serving(now);
  if (tray == null || servedByAll(tray.plates).length === 0) return now;

  return settled(
    now,
    stepped(now, { kind: 'allServed', tray: tray.tray.id }, { kind: 'allServed' }),
  );
}

export const openSendBack = (now: Now, plate: string | null): Now => ({
  ...now,
  sendingBack: plate,
});

export function sendBack(now: Now, plate: string, reason: SentBackReason): Now {
  const { tray } = viewNow(now);
  const on = tray?.plates.find((one) => one.plate.id === plate);
  if (on?.plate.stage !== 'onItsWay') return now;

  return settled(
    now,
    stepped(
      now,
      { kind: 'sendBack', plate, body: { reason } },
      { kind: 'sendBack', plate, reason },
    ),
  );
}

export function pause(now: Now): Now {
  const tray = marking(now);

  return tray == null
    ? now
    : changed(stepped(now, { kind: 'pauseTray', tray: tray.tray.id }, { kind: 'pauseTray' }));
}

export function carryOn(now: Now): Now {
  const { tray } = viewNow(now);
  if (tray?.tray.paused == null) return now;

  return changed(stepped(now, { kind: 'carryOn', tray: tray.tray.id }, { kind: 'carryOn' }));
}

export function leadPauses(now: Now): Now {
  const { tray } = viewNow(now);
  if (tray == null) return now;
  const kind = tray.tray.paused == null ? 'leadPauses' : 'leadCarriesOn';

  return changed({ ...added(now, { turn: { kind, tray: tray.tray.id } }), sendingBack: null });
}

export interface Row {
  key: string;
  plate: ServicePlateRead;
  guest: NextHeld['guest'];
  table: ServiceTableRead;
  items: readonly (string | null)[];
  readyIn: number | null;
  since: string;
  held: NextHeld | null;
}

export function kitchenRows(floor: FloorRead, view: NextView): Row[] {
  const held = view.waiting
    .filter((one) => one.runOut.length === 0)
    .map((one): Row => ({
      key: one.order.id,
      plate: one.order,
      guest: one.guest,
      table: one.table,
      items: one.items,
      readyIn: one.readyIn,
      since: one.since,
      held: one,
    }));
  const mine = new Set(floor.yours.map((one) => one.id));
  const follows = floor.courses.flatMap((course) =>
    course.tables
      .filter((table) => table.section != null && mine.has(table.section.id))
      .flatMap((table) =>
        table.guests.flatMap((guest) =>
          (guest.order?.owed ?? []).flatMap((plate): Row[] => {
            const waits = plate.items.filter((item) => item.state === 'preparing');
            if (plate.stage !== 'toServe' || plate.trayId != null || waits.length === 0) return [];
            const times = course.items
              .filter((item) => waits.some((one) => one.key === item.key))
              .flatMap((item) => (item.readyIn == null ? [] : [item.readyIn]));

            return [
              {
                key: plate.id,
                plate,
                guest,
                table,
                items: waits.map((item) => item.name),
                readyIn: times.length === 0 ? null : Math.max(...times),
                since: plate.owedAt ?? '',
                held: null,
              },
            ];
          }),
        ),
      ),
  );

  return [...held, ...follows].sort((a, b) => a.since.localeCompare(b.since));
}

export function stillWaiting(now: Now): Row[] {
  if (now.servedAt == null) return [];
  const floor = floorNow(now);
  const seats = (row: Row) => row.table.guests.findIndex((one) => one.id === row.guest.id);

  return kitchenRows(floor, viewNow(now))
    .filter((row) => row.table.key === now.servedAt)
    .sort((a, b) => seats(a) - seats(b));
}

export function choose(now: Now, plate: string, choice: HeldChoice): Now {
  const order = platesIn(floorNow(now)).find((one) => one.id === plate);
  if (order == null || ('choice' in order && order.choice === choice)) return now;

  const next = stepped(
    now,
    { kind: 'choice', plate, body: { choice } },
    { kind: 'choice', choice, plate },
  );

  return stillWaiting(next).length === stillWaiting(now).length ? next : changed(next);
}

export const goOn = (now: Now): Now => changed({ ...now, servedAt: null });

export function perTrip(now: Now, by: 1 | -1): Now {
  const { platesPerTrip } = viewNow(now);
  const plates = Math.min(
    PLATES_PER_TRIP.most,
    Math.max(PLATES_PER_TRIP.least, platesPerTrip + by),
  );
  if (plates === platesPerTrip) return now;
  const id = nextId(now);

  return {
    ...added(now, { tap: { kind: 'platesPerTrip', body: { plates } } }),
    kept: now.offlineSince == null ? now.kept : [...now.kept, id],
  };
}

export function undo(now: Now): Now {
  const { undo: line } = now;
  if (line == null) return now;
  const back: Now = {
    ...now,
    steps: now.steps.filter((step) => step.id !== line.step),
    kept: now.kept.filter((id) => id !== line.step),
    undo: null,
    gone: now.gone + 1,
    refused: null,
    failed: false,
    servedAt: line.done.kind === 'choice' ? now.servedAt : null,
    down: line.done.kind === 'takeToTable' ? null : now.down,
  };

  return changed(back);
}

export const undoOver = (now: Now): Now =>
  now.undo == null ? now : { ...now, undo: null, gone: now.gone + 1 };

export function takeRequest(now: Now, request: string): Now {
  if (now.offlineSince != null) return { ...now, refused: { kind: 'request', request } };
  if (now.takenFirst === request)
    return moved({
      ...added(now, { turn: { kind: 'sadeTakes', request } }),
      refused: null,
      takenFirst: null,
      beaten: [...now.beaten, request],
    });

  return moved({ ...added(now, { turn: { kind: 'take', request } }), refused: null });
}

export function doneRequest(now: Now, request: string): Now {
  if (now.offlineSince != null) return { ...now, refused: { kind: 'request', request } };

  return moved({ ...added(now, { turn: { kind: 'done', request } }), refused: null });
}

export const startDecline = (now: Now, request: string): Now =>
  moved({ ...now, refused: null, declining: { request, reason: '', wrong: false } });

export const keepRequest = (now: Now): Now => moved({ ...now, declining: null, refused: null });

export const writeReason = (now: Now, reason: string): Now => ({
  ...now,
  declining: now.declining == null ? null : { ...now.declining, reason, wrong: false },
});

export function declineRequest(now: Now): Now {
  const { declining } = now;
  if (declining == null) return now;
  if (declining.reason.trim() === '') return { ...now, declining: { ...declining, wrong: true } };
  if (now.offlineSince != null)
    return { ...now, refused: { kind: 'request', request: declining.request } };

  return moved({
    ...added(now, { turn: { kind: 'decline', request: declining.request } }),
    declining: null,
    refused: null,
  });
}

export const askKey = (ask: NextAsk) => `${ask.courseId}|${ask.table.key}|${ask.item.key}`;

export function openAsk(now: Now, ask: NextAsk): Now {
  return askedOn({
    ...now,
    told: null,
    refused: null,
    ask: {
      key: askKey(ask),
      table: ask.table.key,
      courseId: ask.courseId,
      item: ask.item.key,
      guests: ask.guests.map((one) => one.guest.id),
      late: {},
      opened: ask,
    },
  });
}

export const closeAsk = (now: Now): Now => changed({ ...now, ask: null, refused: null });

export const leadChoseIn = (now: Now, guest: string) =>
  now.steps.find(
    (step) => 'turn' in step && step.turn.kind === 'leadChose' && step.turn.guest === guest,
  );

const stillAsked = (now: Now, ask: OpenAsk) =>
  ask.guests.filter((guest) => ask.late[guest] == null && !answered(now, ask, guest));

export function answered(now: Now, ask: OpenAsk, guest: string): boolean {
  return now.steps.some(
    (step) =>
      'turn' in step &&
      step.turn.kind === 'answer' &&
      step.turn.guest === guest &&
      step.turn.item === ask.item,
  );
}

export function answer(now: Now, guest: string, choice: string | null): Now {
  const { ask } = now;
  if (ask == null || !stillAsked(now, ask).includes(guest)) return now;
  if (now.offlineSince != null) return { ...now, refused: { kind: 'answer', guest } };
  const first = leadChoseIn(now, guest);
  if (first == null || !('turn' in first) || first.turn.kind !== 'leadChose') {
    const told = askedOn({
      ...added(now, { turn: { kind: 'answer', guest, item: ask.item, with: choice } }),
      refused: null,
    });

    return stillAsked(told, ask).length === 0 ? changed({ ...told, ask: null }) : told;
  }
  const floor = floorNow(now);
  const table = floor.courses
    .find((course) => course.course.id === ask.courseId)
    ?.tables.find((one) => one.key === ask.table);
  const who = table?.guests.find((one) => one.id === guest);
  if (table == null || who == null) return now;
  const late: Late = {
    guest,
    table: ask.table,
    seat: who.seat,
    name: who.name,
    item: ask.item,
    with: first.turn.with,
  };
  const open = { ...ask, late: { ...ask.late, [guest]: late } };
  if (stillAsked({ ...now, ask: open }, open).length > 0)
    return askedOn({ ...now, refused: null, ask: open });

  return changed({ ...now, refused: null, ask: null, told: late });
}

export const turns = (now: Now, turn: Turn): Now => moved(added(now, { turn }));

export function loses(now: Now): Now {
  return { ...now, offlineSince: now.at };
}

export const reconnects = (now: Now): Now => ({
  ...now,
  offlineSince: null,
  kept: [],
  refused: null,
});

export const platesAt = (tray: NextTray, stop: NextStop): NextPlate[] =>
  tray.plates.filter((one) => stop.rows.some((row) => row.plate.plate.id === one.plate.id));

export function keptOnRunOut(now: Now): number {
  const plates = platesIn(floorNow(now));

  return now.steps.filter((step) => {
    if (!now.kept.includes(step.id) || !('tap' in step) || step.tap.kind !== 'mark') return false;
    const { plateId, item } = step.tap.body;

    return plates
      .find((one) => one.id === plateId)
      ?.items.some((one) => one.key === item && one.state === 'runOut');
  }).length;
}

export function passes(now: Now, at: string): Now {
  const over = now.undo != null && Date.parse(at) >= Date.parse(now.undo.until);
  if (!over && at.slice(0, 16) === now.at.slice(0, 16)) return now;

  return over ? undoOver({ ...now, at }) : { ...now, at };
}

/** As it stands at the second of a press, from which its Undo runs two whole minutes. */
export const pressedAt = (now: Now, at: string): Now => ({ ...passes(now, at), at });
