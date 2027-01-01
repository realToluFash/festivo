import type { FloorRead } from '@soirely/domain';

import {
  EIGHT,
  LONG,
  MAIN,
  SADE,
  SUNDAY,
  WATER,
  WEDDING,
  at,
  plateOf,
  request,
  sunday,
  tableKey,
  tonight,
} from './nextEvening.ts';
import {
  type Now,
  allServed,
  answer,
  begun,
  bringAfter,
  check,
  floorNow,
  leadPauses,
  loses,
  mark,
  openAsk,
  reconnects,
  setDown,
  start,
  startDecline,
  takeRequest,
  takeToTable,
  tick,
  turns,
  undoOver,
  viewNow,
} from './nextNow.ts';

/** What the demo's own control makes happen next. The kitchen, the floor lead and the connection are stand-ins. */
export type World =
  | 'pause'
  | 'carryOn'
  | 'ready'
  | 'offline'
  | 'online'
  | 'leadChooses'
  | 'undoOver'
  | 'loaded'
  | 'loadFails';

/** What stands instead of the evening, while it has not been read. */
export type Reading = 'read' | 'opening' | 'failed' | 'noAccess';

export interface Start {
  event: string;
  now: Now;
  reading: Reading;
  /** Somebody else has the tray: said once, until the next step. */
  lost: string | null;
  /** The floor lead changed the order of the tables. */
  moved: string | null;
  turns: readonly World[];
}

type Act = (now: Now) => Now;

const clock =
  (time: string): Act =>
  (now) => ({ ...now, at: at(time) });

const play = (now: Now, ...acts: readonly Act[]) => acts.reduce((done, act) => act(done), now);

const quiet: Act = undoOver;

const [halima, musa, aisha] = [plateOf('halima'), plateOf('musa'), plateOf('aisha')];

const on =
  (plate: string, item = 'jollof'): Act =>
  (now) =>
    mark(now, plate, item, 'on');

const evening = (time: string, floor: FloorRead = tonight()) => begun(floor, at(time));

const inHand = (time: string, floor?: FloorRead) =>
  play(evening(time, floor), start, on(halima), on(musa), on(aisha), (now) =>
    mark(now, aisha, 'plantain', 'notOn'),
  );

/** Aisha's plantain runs out with the tray half filled. */
const ranOut = (time: string) =>
  play(evening(time), start, on(halima), on(musa), on(aisha), (now) =>
    turns(now, { kind: 'runsOut', item: 'plantain' }),
  );

const settledTray = (time: string, floor?: FloorRead) =>
  play(inHand(time, floor), (now) => bringAfter(now, aisha, 'plantain'));

const checkedTray = (time: string, floor?: FloorRead) => play(settledTray(time, floor), check);
const away = (time: string, floor?: FloorRead) => play(checkedTray(time, floor), takeToTable);
const atTable = (time: string, floor?: FloorRead) => play(away(time, floor), setDown);

const oneServed = (time: string) => play(atTable(time), (now) => tick(now, halima));
const lastPlate = (time: string) =>
  play(oneServed('20:16'), clock('20:17'), allServed, clock(time));
const after = (time: string) => play(lastPlate('20:18'), (now) => tick(now, musa), clock(time));

const pausedAt = (act: Act, time: string): Now =>
  play(evening(time), () => act(evening('20:14')), clock('20:15'), leadPauses, clock(time));

const askNow: Act = (now) => {
  const ask = viewNow(now).asks[0];

  return ask == null ? now : openAsk(now, ask);
};

const leadChose =
  (guest: string, choice: string | null): Act =>
  (now) =>
    turns(now, { kind: 'leadChose', guest, item: 'suya', with: choice });

const eight = (time: string) =>
  play(
    evening(time, tonight({ nine: EIGHT, asks: false })),
    (now) => ({ ...now, before: { ...now.before, platesPerTrip: 8 } }),
    start,
    ...EIGHT.map(({ id }) => on(plateOf(id))),
    check,
    takeToTable,
    setDown,
  );

const long = (time: string) =>
  play(
    evening(time, tonight({ nine: LONG, asks: false })),
    start,
    on(halima),
    on(musa),
    on(plateOf('long')),
    (now) => mark(now, plateOf('long'), 'plantain', 'notOn'),
    (now) => bringAfter(now, plateOf('long'), 'plantain'),
    check,
    takeToTable,
    setDown,
  );

const BREAD = request('bread', {
  table: 10,
  words: 'More bread for the table',
  opened: '20:11',
});
const CHAIR = request('chair', {
  table: 9,
  seat: 5,
  words: 'A high chair',
  opened: '20:05',
});
const JUG = request('jug', {
  table: 9,
  seat: 2,
  words: 'Two more water glasses, one of them without ice, and a jug for the far end of the table',
  opened: '20:08',
});

const noWork = (): Now => {
  const floor = tonight({ asks: false, requests: [] });

  return begun(
    {
      ...floor,
      courses: floor.courses.map((course) => ({
        ...course,
        tables: course.tables.map((table) => ({
          ...table,
          guests: table.guests.map((guest) =>
            guest.order == null || guest.order.held
              ? guest
              : { ...guest, order: { ...guest.order, stage: 'served' as const } },
          ),
        })),
      })),
    },
    at('20:16'),
  );
};

const gone = (now: Now): Partial<Start> & { now: Now } => ({ now: quiet(now) });

const STATES = {
  start: () => ({ now: evening('20:16'), turns: ['offline', 'online'] as const }),
  'in-hand': () => gone(inHand('20:16')),
  failed: () =>
    gone(
      play(
        evening('20:16'),
        start,
        on(aisha),
        (now) => mark(now, aisha, 'plantain', 'notOn'),
        on(halima),
        on(musa),
        check,
      ),
    ),
  settled: () => gone(settledTray('20:16')),
  checked: () => gone(checkedTray('20:16')),
  'on-its-way': () => gone(away('20:16')),
  down: () => gone(atTable('20:16')),
  'one-served': () => gone(oneServed('20:16')),
  paused: () => gone(pausedAt(() => oneServed('20:14'), '20:16')),
  'paused-on-its-way': () => gone(pausedAt(() => away('20:14'), '20:16')),
  'paused-filling': () => gone(pausedAt(() => inHand('20:14'), '20:16')),
  'last-plate': () => gone(lastPlate('20:17')),
  after: () => ({ now: after('20:18') }),
  'undo-ends': () => ({ now: after('20:19:50') }),
  'undo-gone': () => gone(after('20:20')),
  ready: () =>
    gone(
      play(
        after('20:20'),
        (now) => turns(now, { kind: 'take', request: WATER.id }),
        (now) => turns(now, { kind: 'done', request: WATER.id }),
        askNow,
        (now) => answer(now, 'kunle', 'jollof'),
        (now) => answer(now, 'remi', 'jollof'),
        (now) => answer(now, 'eleven-six', 'curry'),
        clock('20:24'),
        (now) => turns(now, { kind: 'ready', item: 'plantain' }),
      ),
    ),
  ask: () => gone(play(away('20:16'), askNow)),
  'ask-alone': () => gone(play(evening('20:16', tonight({ nine: [] })), askNow)),
  'lead-chose': () =>
    gone(
      play(away('20:16'), askNow, leadChose('kunle', 'jollof'), (now) =>
        answer(now, 'kunle', 'curry'),
      ),
    ),
  'lead-chose-without': () =>
    gone(
      play(away('20:16'), askNow, leadChose('kunle', null), (now) => answer(now, 'kunle', 'curry')),
    ),
  'last-answer': () =>
    gone(
      play(
        away('20:16'),
        askNow,
        (now) => answer(now, 'kunle', 'jollof'),
        (now) => answer(now, 'eleven-six', 'curry'),
        leadChose('remi', 'jollof'),
      ),
    ),
  'last-answer-late': () =>
    gone(
      play(
        away('20:16'),
        askNow,
        (now) => answer(now, 'kunle', 'jollof'),
        (now) => answer(now, 'eleven-six', 'curry'),
        leadChose('remi', 'jollof'),
        (now) => answer(now, 'remi', null),
      ),
    ),
  'last-answer-another': () =>
    gone(
      play(
        away('20:16', tonight({ asksTwelve: true })),
        askNow,
        (now) => answer(now, 'kunle', 'jollof'),
        (now) => answer(now, 'eleven-six', 'curry'),
        leadChose('remi', 'jollof'),
      ),
    ),
  'run-out': () => gone(ranOut('20:16')),
  landed: () =>
    gone(
      play(ranOut('20:16'), (now) =>
        turns(now, { kind: 'leadChose', guest: 'aisha', item: 'plantain', with: 'curry' }),
      ),
    ),
  'run-out-offline': () => ({
    now: play(
      ranOut('20:15'),
      loses,
      clock('20:16'),
      (now) => mark(now, aisha, 'plantain', 'notOn'),
      (now) => bringAfter(now, aisha, 'plantain'),
    ),
    turns: ['online'] as const,
  }),
  available: () => gone(play(inHand('20:16'), (now) => turns(now, { kind: 'back', item: 'suya' }))),
  offline: () => ({
    now: play(
      evening('20:13'),
      start,
      on(halima),
      on(musa),
      loses,
      clock('20:16'),
      on(aisha),
      (now) => mark(now, aisha, 'plantain', 'notOn'),
      clock('20:17'),
    ),
    turns: ['online'] as const,
  }),
  'offline-at-the-table': () => ({
    now: play(atTable('20:13'), loses, quiet, clock('20:16'), (now) => tick(now, musa)),
    turns: ['online'] as const,
  }),
  nothing: () => ({ now: noWork() }),
  requests: () => ({
    now: play(
      evening('20:11', tonight({ asks: false, requests: [CHAIR, WATER, BREAD] })),
      (now) => turns(now, { kind: 'take', request: CHAIR.id }),
      (now) => turns(now, { kind: 'take', request: WATER.id }),
      clock('20:12'),
      (now) => ({ ...now, takenFirst: BREAD.id }),
      (now) => takeRequest(now, BREAD.id),
      clock('20:16'),
      (now) => startDecline(now, CHAIR.id),
    ),
  }),
  'request-taken': () => ({
    now: { ...evening('20:16'), takenFirst: WATER.id },
  }),
  'long-request': () =>
    gone(
      play(
        evening('20:16', tonight({ requests: [JUG] })),
        start,
        on(halima),
        on(musa),
        on(aisha),
        (now) => mark(now, aisha, 'plantain', 'notOn'),
        (now) => bringAfter(now, aisha, 'plantain'),
        check,
        takeToTable,
        setDown,
        allServed,
        (now) => tick(now, musa),
      ),
    ),
  'eight-plates': () => gone(eight('20:16')),
  'eight-plates-paused': () => gone(pausedAt(() => eight('20:14'), '20:16')),
  'long-name': () => gone(long('20:16')),
  held: () => ({ now: evening('20:16', tonight({ leadChooses: true, requests: [] })) }),
  given: () =>
    gone(
      play(inHand('20:14', tonight({ twelve: true })), clock('20:16'), (now) =>
        turns(now, {
          kind: 'gives',
          tray: 'tray-given',
          table: tableKey(12),
          courseId: MAIN,
          plates: [plateOf('dayo'), plateOf('ene')],
        }),
      ),
    ),
  'not-yours': () => ({ now: evening('20:16'), lost: SADE.name }),
  moved: () => ({ now: evening('20:16'), moved: tableKey(9) }),
  'no-section': () => ({
    now: evening('20:16', tonight({ onSection: false, asks: false, requests: [] })),
  }),
  opening: () => ({
    now: evening('20:16'),
    reading: 'opening' as const,
    turns: ['loaded'] as const,
  }),
  'did-not-load': () => ({ now: evening('20:16'), reading: 'failed' as const }),
  'no-access': () => ({ now: evening('20:16'), reading: 'noAccess' as const }),
} satisfies Record<string, () => Partial<Start> & { now: Now }>;

export type StateKey = keyof typeof STATES;
export const STATE_KEYS = Object.keys(STATES) as StateKey[];

export const stateKeyOf = (value: string | undefined): StateKey =>
  STATE_KEYS.find((key) => key === value) ?? 'start';

export function startOf(key: StateKey): Start {
  const start: Partial<Start> & { now: Now } = STATES[key]();

  return { event: WEDDING, reading: 'read', lost: null, moved: null, turns: [], ...start };
}

export const onSunday = (): Start => ({
  event: SUNDAY,
  now: evening('19:46', sunday()),
  reading: 'read',
  lost: null,
  moved: null,
  turns: [],
});

/** What the control offers once a state's own turns are done: what the floor could do to the screen as it is. */
export function turnAfter({ now, reading }: { now: Now; reading: Reading }): World | null {
  if (reading === 'opening') return 'loaded';
  if (reading !== 'read') return null;
  if (now.offlineSince != null) return 'online';
  if (now.ask != null) return 'leadChooses';
  const { tray } = viewNow(now);
  if (tray != null) return tray.tray.paused == null ? 'pause' : 'carryOn';
  const making = floorNow(now).courses.some((course) =>
    course.items.some((item) => item.state === 'preparing'),
  );

  return making ? 'ready' : 'offline';
}

export function turned(now: Now, world: World): Now {
  switch (world) {
    case 'pause':
    case 'carryOn':
      return leadPauses(now);
    case 'ready':
      return turns(now, { kind: 'ready', item: 'plantain' });
    case 'offline':
      return loses(now);
    case 'online':
      return reconnects(now);
    case 'undoOver':
      return undoOver(now);
    case 'leadChooses': {
      const open = now.ask?.guests.find(
        (guest) =>
          now.ask?.late[guest] == null &&
          viewNow(now).asks.some((ask) => ask.guests.some((one) => one.guest.id === guest)),
      );

      return open == null ? now : leadChose(open, 'jollof')(now);
    }
    case 'loaded':
    case 'loadFails':
      return now;
  }
}
