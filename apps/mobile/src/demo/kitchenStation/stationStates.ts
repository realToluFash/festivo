import { failed, sent } from '../../kit/passPrinting.ts';
import type { Sheet } from './stationActs.ts';
import { CHIDI, SADE, SUNDAY } from '../serviceNext/nextEvening.ts';
import {
  AT,
  BISI,
  type Dish,
  type DishNow,
  ELEVEN,
  FIVE,
  FOUR,
  HOT_EVENING,
  type Laid,
  NINE,
  NOT_STARTED,
  ONE_CURRY,
  SEAT_TWELVE,
  SEVEN,
  SIX,
  SUNDAY_EVENING,
  TARIQ,
  TEN,
  TWELVE,
  TWO,
  TWO_STARTS,
  type Tonight,
  USUAL,
  WAITING,
  WAITING_BEFORE,
  WALE,
  at,
  kitchen,
  trayOf,
} from './stationEvening.ts';
import {
  type Now,
  type Opening,
  type Reply,
  answered,
  askRunOut,
  begun,
  mark,
  openStation,
  openTimes,
  runOut,
  undo,
} from './stationNow.ts';
import {
  flagAdded,
  leadChooses,
  leadMoves,
  marksElsewhere,
  offline,
  online,
  plateMarked,
  runsOutElsewhere,
  trayArrives,
  trayCarriesOn,
  trayLeaves,
  trayPaused,
} from './stationWorld.ts';

export type Reading = 'opening' | 'read' | 'failed' | 'floorOnly' | 'notYours' | 'noStation';

/** Something the demo's own control makes happen: the kitchen, the floor lead and the connection are stand-ins. */
export interface Turn {
  says: string;
  does: (now: Now) => Now;
  reading?: Reading;
}

/** Why Print new trays stayed Off when it was turned on. */
export type PrintRefusal = 'pickerClosed' | 'networkRefused';

export interface Start {
  now: Now;
  reading: Reading;
  turns: readonly Turn[];
  sheet: Sheet | null;
  /** What turning Print new trays on comes to. */
  refuses: PrintRefusal | null;
  startAt: string | null;
  worked: Dish | null;
}

interface State extends Partial<Start> {
  title: string;
  what: string;
  now: Now;
}

const hot = (more: Partial<Opening> = {}, evening: Tonight = HOT_EVENING) =>
  begun({ at: at('20:21'), server: kitchen(evening), ...more });
const pass = (evening: Tonight, clock: string) =>
  begun({ at: at(clock), you: TARIQ, stations: [AT.pass], server: kitchen(evening) });
const PASS_EVENING: Tonight = { laid: [TWO_STARTS, TEN, WAITING, ...NOT_STARTED] };
/** As the plantain stood before it was last marked. */
const EARLIER: Tonight['dishes'] = {
  plantain: { state: 'preparing', readyIn: 20, changed: '20:12', by: BISI },
};
const atPass = () => pass(PASS_EVENING, '20:21');
const printedTwo = (now: Now): Now => ({
  ...now,
  record: sent(now.record, [trayOf(2)], at('20:18')),
});
const PRINTER = { url: 'ipp://pass-printer', name: 'Pass printer' };
const printsNew = (now: Now): Now => ({
  ...now,
  printing: { roll: '80', auto: true, autoSince: at('20:15'), printer: PRINTER },
});

const turn = (says: string, does: Turn['does'], reading?: Reading): Turn =>
  reading == null ? { says, does } : { says, does, reading };
const same = (now: Now) => now;
const OFFLINE = turn('Go offline', offline);
const ONLINE = turn('Back online', online);
const TARIQ_PREPARES = turn('Tariq prepares', (now) => marksElsewhere(now, 'jollof', 'preparing'));
const ARRIVES = turn('Table 5 arrives', (now) => trayArrives(now, 5));
const OPENS = turn('Opens', same, 'read');
const FAILS = turn('Does not open', same, 'failed');

/** The connection is the last thing left to turn. */
export const turnAfter = (now: Now): Turn => (now.held == null ? OFFLINE : ONLINE);

const replying = (now: Now, ...replies: Reply[]): Now => ({ ...now, replies });
const turnedDown = (now: Now, ...dishes: Dish[]) =>
  online(
    dishes.reduce(
      (next, dish) => marksElsewhere(next, dish, 'preparing'),
      dishes.reduce((next, dish) => mark(next, dish, 'preparing', 5), offline(now)),
    ),
  );
const later = (now: Now, clock: string): Now => ({ ...now, at: at(clock) });
const left = { startAt: 'section.left' };

/** Still at the Pass, for its rolls. */
const TEN_STARTS: Laid = {
  ...TEN,
  guests: TEN.guests.map((one) =>
    one.seat === 1 ? { ...one, dishes: [...one.dishes, 'rolls'] } : one,
  ),
  tray: { waiter: CHIDI, started: '20:19' },
};
const OPENED = '18:40';
const ALL_READY: DishNow = { state: 'ready', changed: OPENED };
/** As the first course is fired, before anything has run out. */
const FIRST_TRAYS: Tonight = {
  laid: [
    { ...TWO_STARTS, tray: { waiter: WALE, started: OPENED } },
    { ...TEN, tray: { waiter: CHIDI, started: OPENED } },
  ],
  dishes: { plantain: ALL_READY, suya: ALL_READY },
  fired: OPENED,
};
const INTERRUPTED: Tonight = {
  laid: [TWO, FOUR, TEN_STARTS, WAITING_BEFORE, ONE_CURRY, ...NOT_STARTED],
  dishes: { plantain: { state: 'preparing', changed: '20:12', since: '20:12', by: BISI } },
};

const STATES = {
  'hot-kitchen': {
    title: 'Hot kitchen',
    what: 'The evening runs: every press works. The dashed control is the rest of the kitchen, the floor lead and the connection',
    now: hot(),
    turns: [
      ARRIVES,
      TARIQ_PREPARES,
      turn('Table 2, seat 6 is on', (now) => plateMarked(now, 2, 6, 'on')),
      turn('Milk allergy, seat 4', (now) => flagAdded(now, 10, 4, 'milk')),
      turn('Plantain runs out', (now) => runsOutElsewhere(now, 'plantain')),
      turn('Table 2 leaves', (now) => trayLeaves(now, 2)),
      turn('Table 10 pauses', (now) => trayPaused(now, 10)),
      turn('Table 10 carries on', (now) => trayCarriesOn(now, 10)),
      turn('Lead chooses', (now) => leadChooses(now, 'suya')),
    ],
  },
  'left-to-dish': {
    title: 'Left to dish',
    what: 'Ready, Preparing and its four times, Run out…, and two minutes of Undo',
    now: hot(),
    ...left,
    turns: [TARIQ_PREPARES, ARRIVES],
  },
  heading: {
    title: 'Heading here',
    what: 'A tray on its way, and what it needs',
    now: hot(),
    startAt: 'section.heading',
    turns: [ARRIVES],
  },
  'times-open': {
    title: 'Preparing pressed, no time yet',
    what: 'The dish stays Ready until a time is pressed. Then the dashed control marks it run out elsewhere: the times close, and the card says who',
    now: openTimes(hot(), 'jollof'),
    ...left,
    worked: 'jollof',
    turns: [turn('Jollof runs out', (now) => runsOutElsewhere(now, 'jollof'))],
  },
  'held-up': {
    title: 'Held up',
    what: 'The time given has passed and guests are waiting',
    now: later(hot(), '20:36'),
    startAt: 'dish.plantain',
  },
  offline: {
    title: 'Offline',
    what: 'Marks wait to be sent; Run out… needs a connection. Back online sends them',
    now: mark(offline(hot()), 'jollof', 'preparing', 10),
    ...left,
    turns: [ONLINE],
  },
  'turned-down': {
    title: 'A mark turned down',
    what: 'Mark Jollof rice, then Back online: nothing under the finger moves, and Show update is where Run out… was',
    now: marksElsewhere(offline(hot()), 'jollof', 'preparing'),
    startAt: 'dish.jollof',
    turns: [ONLINE],
  },
  'not-sent': {
    title: 'Not sent',
    what: 'Show update goes to the box; Got it comes back to the dish',
    now: later(turnedDown(hot(), 'jollof'), '20:22'),
    startAt: 'dish.jollof',
    worked: 'jollof',
  },
  'not-sent-several': {
    title: 'Not sent, several dishes',
    what: 'One box, a line for each, and one Got it',
    now: later(turnedDown(hot(), 'jollof', 'curry', 'catfish'), '20:22'),
    ...left,
  },
  'not-sent-gone': {
    title: 'Not sent, for a dish no longer listed',
    what: 'Its line stays in the box with no card under it',
    now: {
      ...later(hot({}, { ...HOT_EVENING, menu: [...USUAL, 'long'] }), '20:22'),
      box: [{ dish: 'long', line: { kind: 'itemNow', item: 'long', state: 'ready', by: TARIQ } }],
    },
    ...left,
  },
  undo: {
    title: 'After a press',
    what: 'Undo for two minutes, in the card under Run out…',
    now: mark(hot(), 'jollof', 'preparing', 10),
    ...left,
    worked: 'jollof',
  },
  'undo-offline': {
    title: 'Undo with no connection',
    what: 'It waits, as a mark does, and is sent once the connection is back',
    now: undo(offline(mark(hot(), 'jollof', 'preparing', 10)), 'jollof'),
    ...left,
    worked: 'jollof',
    turns: [ONLINE],
  },
  'undo-late': {
    title: 'Undo, too late',
    what: 'Pressed with no connection and sent after its two minutes: the dish is as it was marked',
    now: online(later(undo(offline(mark(hot(), 'jollof', 'preparing', 10)), 'jollof'), '20:24')),
    ...left,
    worked: 'jollof',
  },
  'run-out': {
    title: 'Run out, asked first',
    what: 'Cancel works at once; Run out takes no press in its first half second',
    now: askRunOut(hot(), 'curry'),
    ...left,
    worked: 'curry',
  },
  'run-out-lost': {
    title: 'Run out, no answer',
    what: 'The answer is lost and the dish is read again: it has run out',
    now: replying(hot(), 'lost', 'out'),
    ...left,
  },
  'run-out-never-sent': {
    title: 'Run out, never recorded',
    what: 'The answer is lost and the dish is read again: it has not run out, and Run out… works again',
    now: replying(hot(), 'lost', 'still'),
    ...left,
  },
  unconfirmed: {
    title: 'Availability not known',
    what: 'The read fails as well. Check again reads, and sends no second Run out',
    now: answered(
      answered(
        runOut(askRunOut(replying(hot(), 'lost', 'fails', 'fails', 'out'), 'curry')),
        'curry',
      ),
      'curry',
    ),
    ...left,
    worked: 'curry',
  },
  'somebody-first': {
    title: 'Somebody was first',
    what: 'Press Run out… on Coconut curry: Tariq had already marked it',
    now: replying(hot(), 'taken'),
    ...left,
  },
  'runs-out-elsewhere': {
    title: 'Runs out while its time is set',
    what: 'The dashed control marks the plantain run out: its times go, and the card says who',
    now: hot(),
    startAt: 'dish.plantain',
    worked: 'plantain',
    turns: [turn('Plantain runs out', (now) => runsOutElsewhere(now, 'plantain'))],
  },
  'has-run-out': {
    title: 'Run out',
    what: 'Who waits for a choice, and Mark available again. The lead chooses for them one at a time',
    now: hot(),
    startAt: 'dish.suya',
    turns: [1, 2, 3].map(() => turn('Lead chooses', (now) => leadChooses(now, 'suya'))),
  },
  'tray-arrives': {
    title: 'A tray arrives',
    what: 'It goes under the trays already here, and the one being dished stays where it is',
    now: hot(),
    startAt: 'section.here',
    turns: [ARRIVES],
  },
  'tray-leaves': {
    title: 'The tray in front leaves',
    what: 'The next one takes the front, under its own heading',
    now: hot(),
    startAt: 'section.here',
    turns: [turn('Table 2 leaves', (now) => trayLeaves(now, 2))],
  },
  'plate-marked': {
    title: 'The flagged plate goes on',
    what: 'Dish first empties, and the plates under it stay where they are',
    now: hot(),
    startAt: 'tray.2',
    turns: [
      turn('Seat 6 is on', (now) => plateMarked(now, 2, 6, 'on')),
      turn('Seat 5 is on', (now) => plateMarked(now, 2, 5, 'on')),
    ],
  },
  'flag-added': {
    title: 'An allergy recorded late',
    what: 'The tray is already here when it comes',
    now: hot(),
    startAt: 'tray.10',
    turns: [turn('Milk allergy, seat 4', (now) => flagAdded(now, 10, 4, 'milk'))],
  },
  'two-flagged': {
    title: 'Two flagged plates',
    what: 'The fuller instruction: each plate’s place, seat, flags and dishes',
    now: begun({ at: at('20:24'), server: kitchen({ laid: [SIX, WAITING, ...NOT_STARTED] }) }),
    startAt: 'section.here',
    turns: [turn('Seat 8 is on', (now) => plateMarked(now, 6, 8, 'on'))],
  },
  interrupted: {
    title: 'Back after an interruption',
    what: 'The waiter of Table 4 carries on: it was here before Table 2, and goes under it',
    now: begun({ at: at('20:19'), server: kitchen(INTERRUPTED) }),
    startAt: 'section.here',
    turns: [turn('Table 4 carries on', (now) => trayCarriesOn(now, 4))],
  },
  'under-two': {
    title: 'Carries on under two others',
    what: 'Tables 2 and 10 are being dished; Table 4 goes under both',
    now: hot({}, { laid: [...HOT_EVENING.laid, FOUR] }),
    startAt: 'section.here',
    turns: [turn('Table 4 carries on', (now) => trayCarriesOn(now, 4))],
  },
  'tray-forms': {
    title: 'A tray’s other forms',
    what: 'Run out, preparing, not on and on; and seats with no table’s name',
    now: begun({
      at: at('20:24'),
      server: kitchen({ laid: [ELEVEN, SEAT_TWELVE, NINE, TWELVE, WAITING, ...NOT_STARTED] }),
    }),
    startAt: 'section.here',
  },
  'earlier-course': {
    title: 'A dish of an earlier course',
    what: 'It is named with its course wherever it stands',
    now: begun({
      at: at('20:25'),
      server: kitchen({ laid: [SEVEN, TWO, WAITING, ...NOT_STARTED] }),
    }),
    startAt: 'section.here',
  },
  'long-name': {
    title: 'A dish with a long name',
    what: 'Three lines of it, and the line that stays at the list’s edge',
    now: hot(
      {},
      {
        laid: [
          ...HOT_EVENING.laid,
          { number: 19, guests: [1, 2].map((seat) => ({ seat, dishes: ['long' as const] })) },
        ],
      },
    ),
    startAt: 'dish.long',
  },
  'nothing-left': {
    title: 'Nothing on a list',
    what: 'Each list keeps its heading and says so',
    now: begun({ at: at('20:24'), server: kitchen({ laid: [], dishes: {}, menu: [] }) }),
  },
  'the-pass': {
    title: 'The Pass',
    what: 'Mark this plate for a flagged one; Printed and Print under each tray',
    now: printedTwo(atPass()),
    turns: [turn('Table 10 pauses', (now) => trayPaused(now, 10)), OFFLINE],
  },
  'pass-failed': {
    title: 'The Pass, a ticket that did not print',
    what: 'It says so, and Print tries again',
    now: ((now: Now) => ({ ...now, record: failed(now.record, trayOf(2), at('20:19')) }))(atPass()),
    startAt: 'section.here',
  },
  'pass-one-end': {
    title: 'The Pass, the flagged seat at one end',
    what: 'Table 4’s own order: seat 7 is at position 1',
    now: ((now: Now) => ({ ...now, record: sent(now.record, [trayOf(4)], at('20:17')) }))(
      pass(
        {
          laid: [{ ...FOUR, tray: { waiter: SADE, started: '20:17' } }, WAITING, ...NOT_STARTED],
          dishes: EARLIER,
        },
        '20:17',
      ),
    ),
  },
  'pass-paused': {
    title: 'The Pass, a paused tray among others',
    what: 'It goes under those being dished, and comes back to its place when it carries on',
    now: trayPaused(atPass(), 2),
    startAt: 'section.here',
    turns: [turn('Table 2 carries on', (now) => trayCarriesOn(now, 2))],
  },
  'pass-empty': {
    title: 'The Pass, no tray here',
    what: 'Print tickets has nothing to print',
    now: pass({ laid: [WAITING, ...NOT_STARTED], dishes: EARLIER }, '20:16'),
  },
  'print-tickets': {
    title: 'Print tickets',
    what: 'Those not printed yet, or all of them again',
    now: printedTwo(atPass()),
    sheet: 'tickets',
  },
  'print-tickets-none': {
    title: 'Print tickets, none left',
    what: 'All of them again is what is left to choose',
    now: ((now: Now) => ({
      ...now,
      record: sent(now.record, [trayOf(2), trayOf(10)], at('20:20')),
    }))(atPass()),
    sheet: 'tickets',
  },
  'print-tickets-offline': {
    title: 'Print tickets, offline',
    what: 'They print as the screen shows them, and it says as of when',
    now: later(offline(printedTwo(atPass())), '20:24'),
    sheet: 'tickets',
  },
  printing: {
    title: 'Printing, set to print new trays',
    what: 'The roll, and the printer it goes to',
    now: printsNew(printedTwo(atPass())),
    sheet: 'printing',
  },
  'printing-off': {
    title: 'Printing, off',
    what: 'On asks for a printer; the demo answers with one',
    now: printedTwo(atPass()),
    sheet: 'printing',
  },
  'printing-no-printer': {
    title: 'Printing, no printer chosen',
    what: 'Turn it on: it stays off, and says why',
    now: printedTwo(atPass()),
    sheet: 'printing',
    refuses: 'pickerClosed',
  },
  'printing-no-network': {
    title: 'Printing, local network refused',
    what: 'Turn it on: it stays off, and the way to Settings is there',
    now: printedTwo(atPass()),
    sheet: 'printing',
    refuses: 'networkRefused',
  },
  'prints-new': {
    title: 'The Pass prints new trays by itself',
    what: 'Table 5 starts, and its ticket is printed once',
    now: printsNew(printedTwo(pass({ laid: [TWO_STARTS, WAITING, ...NOT_STARTED] }, '20:20'))),
    turns: [
      turn('Table 5 starts', (now) => ({
        ...now,
        server: kitchen({ laid: [TWO_STARTS, FIVE, WAITING, ...NOT_STARTED] }),
        order: [trayOf(2), trayOf(5)],
      })),
    ],
  },
  stations: {
    title: 'Kitchen stations',
    what: 'Any station can be opened, which changes nobody’s own',
    now: hot(),
    sheet: 'stations',
  },
  moved: {
    title: 'Moved by the floor lead',
    what: 'The page follows, and says so',
    now: leadMoves(hot(), AT.pastry, false),
  },
  'as-well': {
    title: 'Two stations',
    what: 'Pastry as well: each tray says which station it is at',
    now: leadMoves(hot(), AT.pastry, true),
  },
  picked: {
    title: 'A station opened on this device',
    what: 'The Pass, opened from Hot kitchen',
    now: openStation(hot({ server: kitchen(PASS_EVENING) }), AT.pass),
  },
  'no-station': {
    title: 'On no station',
    what: 'It asks which to open',
    now: hot({ you: 'Kola Adeyemi', stations: [] }),
    reading: 'noStation',
  },
  'not-started': {
    title: 'No course fired',
    what: 'What is here once the first course is',
    now: begun({ at: at(OPENED), server: [] }),
    turns: [turn('Lead fires', (now) => begun({ at: now.at, server: kitchen(FIRST_TRAYS) }))],
  },
  opening: {
    title: 'Opening',
    what: 'The outline of a tray until it is read',
    now: hot(),
    reading: 'opening',
    turns: [OPENS],
  },
  failed: {
    title: 'Does not open',
    what: 'Try again reads it',
    now: hot(),
    reading: 'failed',
  },
  'fails-to-open': {
    title: 'Opening, and then not',
    what: 'The outline gives way to the notice',
    now: hot(),
    reading: 'opening',
    turns: [FAILS],
  },
  'floor-only': {
    title: 'Works the floor',
    what: 'The kitchen stations are not theirs to open',
    now: hot(),
    reading: 'floorOnly',
  },
  'not-yours': {
    title: 'No access',
    what: 'Somebody who works neither',
    now: hot(),
    reading: 'notYours',
  },
} satisfies Readonly<Record<string, State>>;

export type StateKey = keyof typeof STATES;
export const STATE_KEYS = Object.keys(STATES) as StateKey[];
export const stateOf = (key: StateKey): State => STATES[key];

export const stateKeyOf = (key: string | undefined): StateKey =>
  STATE_KEYS.find((one) => one === key) ?? 'hot-kitchen';

export function startOf(key: StateKey): Start {
  const {
    now,
    reading = 'read',
    turns = [],
    sheet = null,
    refuses = null,
    startAt = null,
    worked = null,
  } = stateOf(key);

  return { now, reading, turns, sheet, refuses, startAt, worked };
}

export const onSunday = (): Start => ({
  now: begun({ at: at('19:50'), event: SUNDAY, server: kitchen(SUNDAY_EVENING) }),
  reading: 'read',
  turns: [],
  sheet: null,
  refuses: null,
  startAt: null,
  worked: null,
});
