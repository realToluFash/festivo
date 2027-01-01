import { HALL, GARDEN, MAIN, at, tableKey } from './leadEvening.ts';
import {
  type Now,
  answer,
  begun,
  comeBack,
  dropOffline,
  fireOpens,
  move,
  pick,
  read,
  sendStep,
} from './leadNow.ts';
import {
  allTroubles,
  chidiPaused,
  hallLeft,
  kitchenTroubles,
  mostServed,
  nextTray,
  nobodyAsked,
  nothingOut,
  onDessert,
  platesOwed,
  prompted,
  queueSaved,
  requestDone,
  requestNameless,
  requestTaken,
  requestYours,
  terrace,
  twelveWait,
  walePaused,
} from './leadTurns.ts';
import { type World, beforeService, boardOf, onMain, roomOf, sunday } from './leadWorld.ts';
import { startBuild } from '../../kit/queueBoard.ts';

export type Reading = 'read' | 'opening' | 'failed';

/** Something the demo's own control makes happen: the team, the connection and the server are stand-ins. */
export interface Turn {
  says: string;
  does: (now: Now) => Now;
  reading?: Reading;
}

interface State {
  title: string;
  what: string;
  now: Now;
  reading?: Reading;
  turns?: readonly Turn[];
  /** The part the list opens at. */
  startAt?: string;
}

export interface Start {
  now: Now;
  reading: Reading;
  turns: readonly Turn[];
  startAt: string | null;
}

const AT = at('20:16');
const on = (more: Partial<Now> = {}, world: World = onMain()) =>
  begun({ at: AT, server: world, ...more });
const before = (more: Partial<Now> = {}, world: World = beforeService()) =>
  begun({ at: at('18:52'), server: world, ...more });
const after = (does: (world: World, now: string) => World, time = AT): World =>
  does(onMain(), time);

const turn = (says: string, does: (now: Now) => Now): Turn => ({ says, does });
const team = (says: string, does: (world: World, now: string) => World): Turn =>
  turn(says, (now) => ({ ...now, server: does(now.server, now.at) }));
const TAKES = team('Chidi takes it', requestTaken);
const DONE = team('Request done', requestDone);
const NEXT_TRAY = team('Chidi’s next tray', nextTray);
const OPENS: Turn = { says: 'It opens', does: (now) => now, reading: 'read' };
const FAILS: Turn = { says: 'It fails', does: (now) => now, reading: 'failed' };

const fires = (more: Partial<Now>) => on({ open: fireOpens(roomOf(onMain())), ...more });
const choosing = { kind: 'choose' } as const;
const dessert = () => after(onDessert, at('21:06'));
const suggests = () => after(mostServed, at('20:32'));
const building = () => {
  const garden = boardOf(onMain()).sections.find(({ id }) => id === GARDEN.id);
  const now = on({ section: GARDEN.id, open: { kind: 'queue' } });

  return garden == null
    ? now
    : pick({ ...now, queue: startBuild(now.queue, garden, true) }, tableKey(11));
};

const STATES = {
  on: {
    title: 'Service, on',
    what: 'Fire main course, then watch the room. The dashed control is the team at work',
    now: on(),
    turns: [TAKES, NEXT_TRAY, DONE],
  },
  going: {
    title: 'How it’s going',
    what: 'The course, each section and its trays. A tray is paused from here, and given on from its alert',
    now: on(),
    startAt: 'now',
  },
  kitchen: {
    title: 'The kitchen, and the page’s end',
    what: 'Every dish as its station last marked it, the earlier courses, and the thresholds',
    now: on(),
    startAt: 'kitchen',
  },
  fire: {
    title: 'Fire',
    what: 'One table is left, so the button names it. Two quick presses fire once',
    now: fires({}),
  },
  'fire-tables': {
    title: 'Fire, at tables of your choice',
    what: 'With nothing ticked, nothing is fired and the sheet says so',
    now: fires({
      open: { kind: 'fire', course: MAIN, scope: choosing, ticked: [], error: true },
    }),
  },
  'fire-refused': {
    title: 'Fire, turned down',
    what: 'What did not happen, then why. Press Fire main course at Table 7',
    now: fires({ answers: ['refused'] }),
  },
  'fire-nothing': {
    title: 'Fire, with nothing left there',
    what: 'Somebody has fired Table 7 meanwhile. Press Fire main course at Table 7',
    now: (() => {
      const now = fires({
        open: {
          kind: 'fire',
          course: MAIN,
          scope: { kind: 'section', id: HALL.id },
          ticked: [],
          error: false,
        },
      });
      const key = tableKey(7);

      return {
        ...now,
        kept: now.server,
        server: {
          ...now.server,
          fired: { ...now.server.fired, [key]: { ...now.server.fired[key], [MAIN]: AT } },
        },
      };
    })(),
  },
  'lost-fired': {
    title: 'No answer: it was fired',
    what: 'Press Fire main course at Table 7: no answer comes, the room is read, and it was fired',
    now: fires({ answers: ['lost'], reads: ['done'] }),
  },
  'lost-not-fired': {
    title: 'No answer: it was not fired',
    what: 'The same press: the room is read, and Table 7 is still to fire',
    now: fires({ answers: ['lostUndone'], reads: ['done'] }),
  },
  'lost-partly': {
    title: 'No answer: fired in part',
    what: 'Two tables are asked for; the read finds one of them fired',
    now: on(
      {
        open: {
          kind: 'fire',
          course: 'dessert',
          scope: choosing,
          ticked: [tableKey(1), tableKey(5)],
          error: false,
        },
        answers: ['lostPartly'],
        reads: ['done'],
      },
      suggests(),
    ),
  },
  'lost-read-fails': {
    title: 'No answer, and the room is not read',
    what: 'Check again takes the steps’ place, and only reads. The first time it fails too',
    now: fires({ answers: ['lostUndone'], reads: ['failed', 'failed', 'done'] }),
  },
  'lost-read-waits': {
    title: 'No answer, and the read takes long',
    what: 'The steps stay off until the dashed control lets the read end',
    now: fires({ answers: ['lost'], reads: ['held'] }),
    turns: [turn('The read ends', (now) => ({ ...now, reads: now.reads.slice(1) }))],
  },
  'next-lost': {
    title: 'Next course, no answer',
    what: 'Press Next course and Move to dessert: the read finds the room on dessert',
    now: on({ answers: ['lost'], reads: ['failed', 'done'] }),
  },
  suggested: {
    title: 'The next course suggested',
    what: 'Enough tables are served. Not yet puts it off for five minutes',
    now: begun({ at: at('20:32'), server: suggests() }),
  },
  'held-back': {
    title: 'Suggestion put off',
    what: 'The line says when it comes back',
    now: begun({
      at: at('20:33'),
      server: { ...suggests(), suggests: { heldUntil: at('20:38') } },
    }),
    turns: [
      turn('20:38', (now) => ({
        ...now,
        at: at('20:38'),
        server: { ...now.server, suggests: { heldUntil: null } },
      })),
    ],
  },
  prompt: {
    title: 'The run of show asks',
    what: 'First dance has started, and it is linked to dessert',
    now: begun({ at: at('20:32'), server: prompted(after(mostServed), AT) }),
  },
  thresholds: {
    title: 'When to suggest the next course',
    what: 'A row for each course not yet fired, 50% to 100% in tens',
    now: on({ thresholds: true }),
    startAt: 'thresholds',
  },
  dessert: {
    title: 'The last course',
    what: 'End service… takes Next course’s place, and asks first',
    now: begun({ at: at('21:06'), server: dessert() }),
  },
  'end-lost': {
    title: 'End service, no answer',
    what: 'Press End service… and End service: the read finds it ended',
    now: begun({ at: at('21:06'), server: dessert(), answers: ['lost'], reads: ['done'] }),
  },
  ended: {
    title: 'After the end',
    what: 'The sentence, and what still works',
    now: begun({ at: at('22:10'), server: { ...dessert(), phase: 'ended', endedAt: at('22:08') } }),
  },
  before: {
    title: 'Before service',
    what: 'Start service, and each section’s queue to set up first',
    now: before(),
  },
  'start-lost': {
    title: 'Start service, no answer',
    what: 'Press Start service: no answer comes, and the read finds it started',
    now: before({ answers: ['lost'], reads: ['failed', 'done'] }),
  },
  'no-menu': {
    title: 'Before service, no menu',
    what: 'The line says what is missing, and nothing can be pressed',
    now: before({}, { ...beforeService(), menu: false }),
  },
  'not-happening': {
    title: 'Before the event is on',
    what: 'The sentence alone',
    now: before({}, { ...beforeService(), happening: false }),
  },
  'alert-clears': {
    title: 'An alert clears',
    what: 'On an iPad the chosen section stays chosen and in its place. Alerts takes no press for half a second',
    now: on({ section: GARDEN.id }),
    turns: [DONE],
    startAt: 'alerts',
  },
  'alert-taken': {
    title: 'A request’s alert changes in place',
    what: 'Somebody takes it: its line changes, and it is not read out again',
    now: on(),
    turns: [TAKES, DONE],
    startAt: 'alerts',
  },
  'alert-yours': {
    title: 'A request you are on',
    what: 'Its alert says so, in place of a name',
    now: on({}, after(requestYours)),
    turns: [DONE],
    startAt: 'alerts',
  },
  'alert-nameless': {
    title: 'A request whose taker’s name was erased',
    what: 'Its alert says that someone is on it. Spanish has a line of its own for it',
    now: on({}, after(requestNameless)),
    turns: [DONE],
    startAt: 'alerts',
  },
  'other-alerts': {
    title: 'The other kinds of alert',
    what: 'Each has its one button, and none acts at once',
    now: on({}, after(allTroubles)),
    startAt: 'alerts',
  },
  'no-alerts': {
    title: 'Nothing needs you',
    what: 'Alerts keeps its place with one line',
    now: on({}, requestDone(nextTray(after(nothingOut), AT), AT)),
    startAt: 'alerts',
  },
  'request-young': {
    title: 'A request under five minutes',
    what: 'It is an alert from its fifth minute',
    now: begun({ at: at('20:12'), server: onMain() }),
    turns: [turn('A minute goes by', (now) => ({ ...now, at: at('20:13') }))],
    startAt: 'alerts',
  },
  paused: {
    title: 'A paused tray',
    what: 'Give to… on its alert opens who else is on the section',
    now: on({}, after(walePaused)),
    startAt: 'alerts',
  },
  give: {
    title: 'Give to…',
    what: 'One press on a name gives the tray',
    now: on({ open: { kind: 'give', tray: 'tray.wale' } }, after(walePaused)),
  },
  'give-nobody': {
    title: 'Give to…, with nobody else',
    what: 'The sheet says so, and leads to Team',
    now: on({ open: { kind: 'give', tray: 'tray.chidi' } }, after(chidiPaused)),
  },
  queue: {
    title: 'A section’s queue',
    what: 'Each move acts at once. On an iPad it stands beside the sections',
    now: on({ section: GARDEN.id, open: { kind: 'queue' } }),
    startAt: 'column',
  },
  'queue-building': {
    title: 'Building a queue',
    what: 'Press the tables in the order trays go to them, then save',
    now: building(),
    startAt: 'column',
  },
  'queue-taken': {
    title: 'Somebody else saves first',
    what: 'Let Sade save, then save yours: theirs stands, and the line says so',
    now: building(),
    turns: [team('Sade saves', queueSaved(GARDEN.id, [10, 9, 11]))],
    startAt: 'column',
  },
  'queue-offline': {
    title: 'A queue, with no connection',
    what: 'A move that was not made says why',
    now: move(
      dropOffline(on({ section: GARDEN.id, open: { kind: 'queue' } }), AT),
      GARDEN.id,
      tableKey(11),
      'up',
    ),
    turns: [turn('Back online', comeBack)],
    startAt: 'column',
  },
  'queue-owed': {
    title: 'A plate owed',
    what: 'Its table goes first, and says so',
    now: on({ section: HALL.id, open: { kind: 'queue' } }, after(platesOwed)),
    startAt: 'column',
  },
  'run-out': {
    title: 'A dish has run out',
    what: 'Choose for one guest, or for everyone at once',
    now: on({ open: { kind: 'runOut', over: null } }),
  },
  'run-out-one': {
    title: 'Choosing for one guest',
    what: 'What their record rules out is said, and not offered',
    now: on({ open: { kind: 'runOut', over: { kind: 'one', guest: 'guest.11.5' } } }),
  },
  'run-out-all': {
    title: 'A choice for everyone',
    what: 'It names who it leaves out because of a flag',
    now: on(
      { open: { kind: 'runOut', over: { kind: 'all', choice: { with: 'jollof', ask: false } } } },
      after(nobodyAsked),
    ),
  },
  'run-out-twelve': {
    title: 'A choice for a larger group',
    what: 'Three are named and the rest counted; who was asked at the table stays asked',
    now: on(
      { open: { kind: 'runOut', over: { kind: 'all', choice: { with: 'jollof', ask: false } } } },
      after(twelveWait),
    ),
  },
  offline: {
    title: 'No connection',
    what: 'The page keeps what it last read; the steps are off and say why',
    now: dropOffline(on(), AT),
    turns: [turn('Back online', comeBack)],
  },
  'pause-fails': {
    title: 'A tray that could not be paused',
    what: 'The line is under the sections',
    now: { ...on(), failed: 'pause' },
    startAt: 'sections',
  },
  'kitchen-troubles': {
    title: 'The kitchen held up',
    what: 'A dish held up at its station, and a station with nobody on it',
    now: on({}, after(kitchenTroubles)),
    startAt: 'kitchen',
  },
  'hall-left': {
    title: 'A section with nobody on it',
    what: 'It comes first, and its alert leads to Team',
    now: on({}, after(hallLeft)),
    startAt: 'sections',
  },
  terrace: {
    title: 'A section with no table yet',
    what: 'Its queue says so, and that nobody is on it',
    now: on({ section: 'terrace', open: { kind: 'queue' } }, after(terrace)),
    startAt: 'column',
  },
  plan: {
    title: 'Plan, on an iPad',
    what: 'Every table in its section. Press one to open it',
    now: on({ view: 'plan' }),
  },
  list: {
    title: 'List, on an iPad',
    what: 'Every table as a row, in the order its column heads are pressed for',
    now: on({ view: 'list' }),
  },
  table: {
    title: 'A table opened, on an iPad',
    what: 'Its flagged guests, its trays and each seat',
    now: on({ view: 'plan', open: { kind: 'table', table: tableKey(9) } }),
  },
  'no-right': {
    title: 'Without the right to run the floor',
    what: 'The service and the room to look at: no steps, no alerts',
    now: on({ view: 'plan' }, { ...onMain(), manage: false }),
  },
  opening: {
    title: 'Opening',
    what: 'The outline until the room is read',
    now: on(),
    reading: 'opening',
    turns: [OPENS],
  },
  'fails-to-open': {
    title: 'Opening, and then not',
    what: 'The outline gives way to the notice, and Try again reads it',
    now: on(),
    reading: 'opening',
    turns: [FAILS],
  },
  'going-fails': {
    title: '“How it’s going” does not load',
    what: 'The service’s card still works, and the rest tries again by itself',
    now: on({ fails: 'going' }),
    turns: [turn('It loads', (now) => ({ ...now, fails: null }))],
  },
} satisfies Readonly<Record<string, State>>;

export type StateKey = keyof typeof STATES;
export const STATE_KEYS = Object.keys(STATES) as StateKey[];
export const stateOf = (key: StateKey): State => STATES[key];

export const stateKeyOf = (key: string | undefined): StateKey =>
  STATE_KEYS.find((one) => one === key) ?? 'on';

export function startOf(key: StateKey): Start {
  const { now, reading = 'read', turns = [], startAt = null } = stateOf(key);

  return { now, reading, turns, startAt };
}

/** The last table's Fire had no answer, and the read has found it fired. */
export const justFired = (): Start => ({
  ...startOf('on'),
  now: {
    ...read(answer(sendStep(fires({ answers: ['lost'], reads: ['done'] }), 'fire'), AT)),
    at: at('20:17'),
  },
  turns: [],
});

export const onSunday = (): Start => ({
  now: before({}, sunday()),
  reading: 'read',
  turns: [],
  startAt: null,
});

/** What the dashed control does once a state's own turns are through: the connection goes, and comes back. */
export const turnAfter = (now: Now): Turn =>
  now.offlineSince == null
    ? turn('Go offline', (was) => dropOffline(was, was.at))
    : turn('Back online', comeBack);
