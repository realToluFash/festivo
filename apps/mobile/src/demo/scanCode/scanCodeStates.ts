import {
  type Answer,
  type Door,
  checkIn,
  gotIt,
  losesConnection,
  next,
  read,
  reconnects,
  resultShows,
} from './scanCodeFlow.ts';
import { GUESTS, type Known, ME, NOBODYS, at, codeOf, doorList, idOf } from './scanCodeSample.ts';

/** What the demo's own control does next. The camera, the connection and the server are all stand-ins. */
export type Step =
  | { do: 'read'; code: string }
  | { do: 'offline' }
  | { do: 'online' | 'answer'; answers?: Partial<Record<Known, Answer>> }
  | { do: 'list' }
  | { do: 'camera' };

export interface Start {
  door: Door;
  steps: readonly Step[];
}

const reads = (who: Known): Step => ({ do: 'read', code: codeOf(GUESTS[who]) });
const UNKNOWN: Step = { do: 'read', code: NOBODYS };

/** The codes the control hands over once a state's own steps are done, round and round. */
export const ROUND: readonly Step[] = [reads('musa'), reads('adebayo'), UNKNOWN, reads('jamal')];

const answersOf = (answers: Partial<Record<Known, Answer>>) =>
  Object.fromEntries(
    Object.entries(answers).map(([who, answer]) => [idOf(who as Known), answer] as const),
  );

export function stepped(door: Door, step: Step): Door {
  switch (step.do) {
    case 'read':
      return read(door, step.code);
    case 'offline':
      return losesConnection(door);
    case 'online':
    case 'answer':
      return reconnects(door, answersOf(step.answers ?? {}));
    case 'list':
      return { ...door, list: doorList(248), offlineSince: null };
    case 'camera':
      return { ...door, camera: 'ready' };
  }
}

/** A refusal with its result closed has no notice drawn yet, so the control never brings one. */
export const stepsLeft = (door: Door, steps: readonly Step[]): readonly Step[] =>
  steps.filter(
    (step) =>
      !('answers' in step) ||
      !door.waiting.some(
        ({ guestId }) =>
          answersOf(step.answers ?? {})[guestId] === 'closed' && !resultShows(door, guestId),
      ),
  );

const READY: Door = {
  now: at('18:45'),
  camera: 'ready',
  list: doorList(248),
  waiting: [],
  offlineSince: null,
  open: null,
  scans: 0,
  recorded: [],
  erased: 0,
  ended: null,
};

const scan = (door: Door, who: Known) => read(door, codeOf(GUESTS[who]));
const arrives = (door: Door, who: Known) => checkIn(door, door.scans, idOf(who));

const GUEST = scan(READY, 'musa');
const LATER: Door = { ...READY, now: at('18:46') };
const OFFLINE = arrives(
  scan(
    {
      ...READY,
      now: at('19:07'),
      list: doorList(259),
      offlineSince: at('19:05'),
      waiting: [
        { guestId: idOf('zainab'), at: at('19:05'), by: ME },
        { guestId: idOf('ngozi'), at: at('19:06'), by: ME },
      ],
    },
    'anjali',
  ),
  'anjali',
);
const OFFLINE_READY = next(OFFLINE, OFFLINE.scans);
const OFFLINE_PARTY = scan(OFFLINE_READY, 'jamal');
const ERASED_FIRST = { anjali: 'erased', ngozi: 'later' } as const;
const ERASED_PARTY = stepped(OFFLINE_PARTY, { do: 'online', answers: ERASED_FIRST });
const SECOND: Step = { do: 'answer', answers: { ngozi: 'erased' } };

const STATES = {
  ready: {
    door: READY,
    steps: [
      reads('musa'),
      reads('adebayo'),
      UNKNOWN,
      { do: 'offline' },
      reads('anjali'),
      { do: 'online' },
      reads('jamal'),
    ],
  },
  guest: { door: GUEST, steps: ROUND.slice(1) },
  arrived: { door: arrives(GUEST, 'musa'), steps: ROUND.slice(1) },
  already: { door: scan(LATER, 'adebayo'), steps: [] },
  unknown: { door: read(LATER, NOBODYS), steps: [] },
  offline: { door: OFFLINE, steps: [{ do: 'online' }] },
  'offline-ready': { door: OFFLINE_READY, steps: [reads('jamal'), { do: 'online' }] },
  'camera-refused': { door: { ...READY, camera: 'refused' }, steps: [] },
  'no-list': {
    door: { ...READY, list: null, offlineSince: at('18:45') },
    steps: [{ do: 'list' }],
  },
  opening: { door: { ...READY, camera: 'opening' }, steps: [{ do: 'camera' }] },
  party: { door: scan({ ...READY, list: doorList(248, true) }, 'jamal'), steps: [] },
  'not-coming': { door: scan(READY, 'camille'), steps: [] },
  recorded: { door: reconnects(OFFLINE), steps: [] },
  'offline-first': { door: OFFLINE, steps: [{ do: 'online', answers: { anjali: 'first' } }] },
  first: { door: reconnects(OFFLINE, answersOf({ anjali: 'first' })), steps: [] },
  'offline-party': {
    door: OFFLINE_PARTY,
    steps: [{ do: 'online', answers: ERASED_FIRST }, SECOND],
  },
  'erased-party': { door: ERASED_PARTY, steps: [SECOND] },
  erased: { door: next(ERASED_PARTY, ERASED_PARTY.scans), steps: [reads('jamal'), SECOND] },
  'got-it': { door: gotIt(ERASED_PARTY), steps: [SECOND] },
  'offline-closed': { door: OFFLINE, steps: [{ do: 'online', answers: { anjali: 'closed' } }] },
  'not-recorded': { door: reconnects(OFFLINE, answersOf({ anjali: 'closed' })), steps: [] },
  ended: { door: { ...OFFLINE, list: null, open: null, ended: { unsynced: 3 } }, steps: [] },
} satisfies Record<string, Start>;

export type StateKey = keyof typeof STATES;
export const STATE_KEYS = Object.keys(STATES) as StateKey[];

export const stateKeyOf = (value: string | undefined): StateKey =>
  STATE_KEYS.find((key) => key === value) ?? 'ready';

export const startOf = (key: StateKey): Start => STATES[key];
