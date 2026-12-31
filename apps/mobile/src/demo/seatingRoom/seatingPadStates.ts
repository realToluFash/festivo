import type { RoomFeature, SeatingPlan } from '@soirely/api-client';

import { type Pad, type Step, padActed, padOf } from './seatingPad.ts';
import { padAnswered } from './seatingPadAnswers.ts';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { PRESETS, type Rights, startedPlan, withPreset } from './seatingRoomRules.ts';
import {
  EVERYONE_SEATED,
  GUESTS,
  NEEDS_LEAD,
  TOP,
  WEDDING,
  WITH_ROW_AND_SEAT,
  crowd,
  guestId,
  landmark,
  table,
} from './seatingRoomSample.ts';
import type { Hit, Sight } from './seatingRoomSight.ts';
import {
  type Board,
  type Start,
  SEATED_AWAY,
  type StateKey,
  WALKED_IN,
  WALKS_IN,
  elsewhere,
  floorOf,
  leaves,
  onTheDay,
  putIn,
  startIn,
  startOf,
  stateKeyOf,
  without,
} from './seatingRoomStates.ts';
import { type Language, namesIn, sizesIn, speechIn } from './seatingRoomWords.ts';

export interface PadStart {
  start: Start;
  pad: Pad;
  /** Somebody already on their way over the room, for the pictures: a finger takes it from there. */
  carried: { guestId: string; over: Exclude<Hit, { kind: 'floor' }> } | null;
  endOfList: boolean;
}

const VIEW_ONLY: Rights = { manageSeating: false, manageGuests: false };
const SEATING_ONLY: Rights = { manageSeating: true, manageGuests: false };

const AMAKA = 'Amaka Eze';
const PARTY = 'Adebayo Ogunlesi';
const MARTA = 'Marta Silva';
const HALIMA = 'Halima Yusuf';
const ADAORA = 'Adaora Nnamdi';

const chair = (n: number, seat: number) => ({ kind: 'table', id: table(n), seat }) as const;
const near = (n: number): Step => ({
  pad: 'sight',
  sight: { kind: 'places', ids: [table(n)] } satisfies Sight,
});
/** Where the room lies at 50% beside the guests, once they are folded away. */
const HALF_SIZE: Sight = { kind: 'at', s: 0.25, at: [1848, 904] };
const tapTable = (id: string): Step => ({ pad: 'tapPlace', placeId: id });
const tapChair = (n: number, seat: number): Step => ({ pad: 'tapChair', chair: chair(n, seat) });
const pick = (name: string): Step => ({ act: 'pick', guestId: guestId(name) });
const move = (name: string): Step => ({ act: 'move', guestId: guestId(name) });
const showSeat = (name: string): Step => ({ act: 'showSeat', guestId: guestId(name) });
const search = (typed: string, unsure = false): Step => ({
  act: 'filter',
  filter: { search: typed, unsure },
});
const view = (to: Pad['view']): Step => ({ pad: 'view', view: to });
const TRAY: Act = { act: 'tray', open: true };
const INCLUDE: Act = { act: 'filter', filter: { unsure: true } };
const HEARD: Act = { act: 'heard' };
const SEAT: Step = { pad: 'mode', mode: 'seat' };
const SHUT: Act = { act: 'tray', open: false };
const OFF: Act = { act: 'online', online: false };
const BY_THE_GARDEN: Step = { pad: 'shows', shows: { section: 'garden' } };

/** Each press with the server's answer to it, so a state is one a member can reach. */
export function padPlayed(pad: Pad, ...steps: readonly Step[]): Pad {
  return steps.reduce(
    (now, step) => padAnswered(padActed(now, step), namesIn(speechIn('en'))),
    pad,
  );
}

function meanwhile(pad: Pad, change: (plan: SeatingPlan) => SeatingPlan): Pad {
  return { ...pad, floor: elsewhere(pad.floor, change) };
}

const room = (plan: SeatingPlan = WEDDING, more = {}) =>
  padOf(floorOf(plan, { tray: false, ...more }));
const guests = () => padPlayed(room(), TRAY);
const amakaIn = () => padPlayed(guests(), pick(AMAKA), tapTable(table(3)), HEARD);
const found = (name: string, unsure = false) => padPlayed(guests(), search(name, unsure));
const swapping = () => padPlayed(amakaIn(), SHUT, near(3), move(HALIMA), tapChair(3, 4));
const swapped = () => padPlayed(swapping(), { act: 'swap' });
const swappedLate = () => meanwhile(swapped(), putIn(MARTA, [table(5), 9]));
const refusedUndo = () => padPlayed(swappedLate(), { act: 'undo' });
const reviewed = (change?: (plan: SeatingPlan) => SeatingPlan) =>
  padPlayed(change == null ? refusedUndo() : meanwhile(refusedUndo(), change), { act: 'review' });
const spaceMade = () =>
  padPlayed(amakaIn(), SHUT, near(3), tapChair(3, 10), { pad: 'space', chair: chair(3, 10) });
const colleagueIn = (pad: Pad) => meanwhile(pad, putIn(ADAORA, [table(3), 9]));

function apart(): Pad {
  const beside = [
    [ADAORA, 6],
    ['Anjali Mehta', 7],
    ['Ayodele Fashola', 9],
    ['Ifeanyi Obi', 10],
  ] as const;
  const plan = beside.reduce((now, [name, seat]) => putIn(name, [table(6), seat])(now), WEDDING);

  return padPlayed(padPlayed(room(plan), TRAY), pick('Alhaji Musa Bello'), tapTable(table(6)));
}

function settingsIn(language: Language, system: 'metric' | 'us' = 'metric'): Pad {
  const { written } = sizesIn(speechIn(language), system);
  const { roomName, widthCm, lengthCm } = WEDDING;

  return padPlayed(room(WEDDING, { system }), {
    pad: 'settings',
    draft: { name: roomName ?? '', width: written(widthCm), length: written(lengthCm) },
  });
}

function tooSmall(language: Language): Pad {
  const pad = settingsIn(language);
  const { written } = sizesIn(speechIn(language), 'metric');

  return padPlayed(
    pad,
    { pad: 'draft', draft: withPreset(pad.settings!.draft, PRESETS[1], written) },
    { pad: 'saveRoom', locale: language },
  );
}

const OTHER_LANDMARKS: readonly RoomFeature[] = [
  landmark('dance-floor', 'dance_floor', [1200, 1025, 500, 220]),
  landmark('pillar', 'pillar', [1860, 1025, 50, 50]),
];

type Made = (language: Language) => Pad | { pad: Pad; more: Partial<Omit<PadStart, 'pad'>> };

const DRAWN = {
  room: [['Seating', 1], () => room()],
  table: [['Seating', 2], () => padPlayed(room(), tapTable(TOP))],
  'table-small': [
    ['SeatingOpenPointsMore', 23],
    () => padPlayed(room(), { pad: 'sight', sight: HALF_SIZE }, tapTable(table(2))),
  ],
  add: [['Seating', 3], () => padPlayed(room(), { pad: 'toggle', what: 'add' })],
  key: [['Seating', 3], () => padPlayed(room(), { pad: 'toggle', what: 'key' })],
  'taken-chair': [['Seating', 4], () => padPlayed(room(), SEAT, SHUT, near(3), tapChair(3, 4))],
  dragging: [
    ['Seating', 5],
    () => ({
      pad: guests(),
      more: { carried: { guestId: guestId(AMAKA), over: { kind: 'place', placeId: table(3) } } },
    }),
  ],
  picked: [['Seating', 6], () => padPlayed(guests(), pick(AMAKA))],
  settings: [
    ['Seating', 7],
    (language) => ({
      pad: settingsIn(language),
      more: { start: { ...startOf('no-plan', language), presetsOpen: true } },
    }),
  ],
  'settings-refused': [['Seating', 8], tooSmall],
  'no-plan': [['Seating', 11], () => padOf(floorOf(null))],
  tables: [['Seating', 12], () => padPlayed(room(), view('tables'), tapTable(TOP))],
  'list-opened': [
    ['Seating', 13],
    () => padPlayed(room(), view('list'), { pad: 'openRow', placeId: TOP }),
  ],
  'list-chosen': [['Seating', 14], () => padPlayed(room(), view('list'), tapTable(TOP))],
  filter: [
    ['Seating', 15],
    () => padPlayed(room(), view('tables'), BY_THE_GARDEN, { pad: 'toggle', what: 'filter' }),
  ],
  'delete-ask': [
    ['SeatingOpenPointsMore', '13, 14'],
    () =>
      padPlayed(room(), tapTable(table(3)), {
        pad: 'ask',
        ask: { kind: 'delete', id: table(3) },
      }),
  ],
  deleted: [
    ['SeatingMore', 2],
    () =>
      padPlayed(
        room(),
        tapTable(table(3)),
        { pad: 'ask', ask: { kind: 'delete', id: table(3) } },
        { pad: 'delete' },
      ),
  ],
  needs: [
    ['SeatingOpenPointsMore', '21, 22'],
    () => padPlayed(guests(), search('Williams', true), pick(NEEDS_LEAD)),
  ],
  'party-short': [['SeatingMore', 4], () => padPlayed(amakaIn(), pick(PARTY), tapTable(table(3)))],
  'party-seated': [['SeatingMore', 5], () => padPlayed(amakaIn(), pick(PARTY), tapTable(table(5)))],
  'empty-chair': [['SeatingMore', 6], () => padPlayed(amakaIn(), SHUT, near(3), tapChair(3, 10))],
  'last-chair': [
    ['SeatingMore', 7],
    () =>
      padPlayed(amakaIn(), SHUT, near(3), tapChair(3, 10), {
        pad: 'seatAGuest',
        chair: chair(3, 10),
      }),
  ],
  swap: [['SeatingMore', 8], swapping],
  swapped: [['SeatingMore', 9], swapped],
  'taken-first': [
    ['SeatingMore', 10],
    () =>
      padPlayed(colleagueIn(padPlayed(guests(), pick(AMAKA))), {
        act: 'seatAt',
        chair: chair(3, 9),
      }),
  ],
  found: [['SeatingMore', 11], () => found('Marta')],
  'show-seat': [['SeatingMore', 12], () => padPlayed(found('Marta'), showSeat(MARTA))],
  'everyone-seated': [['SeatingMore', 13], () => padPlayed(room(EVERYONE_SEATED), TRAY)],
  'needs-hidden': [
    ['SeatingRefined', 1],
    () =>
      padPlayed(
        room(WEDDING, { may: SEATING_ONLY }),
        TRAY,
        search('Williams', true),
        pick(NEEDS_LEAD),
      ),
  ],
  landmarks: [
    ['SeatingRefined', 2],
    () =>
      padPlayed(
        room({ ...WEDDING, features: [...WEDDING.features, ...OTHER_LANDMARKS] }),
        TRAY,
        pick(AMAKA),
      ),
  ],
  'dragging-chair': [
    ['SeatingRefined', 3],
    () => ({
      pad: padPlayed(guests(), near(3)),
      more: {
        carried: {
          guestId: guestId(AMAKA),
          over: { kind: 'chair', placeId: table(3), seat: 9 },
        },
      },
    }),
  ],
  'list-end': [
    ['SeatingRefined', 4],
    () => ({
      pad: padPlayed(room(), view('list'), { pad: 'openRow', placeId: table(10) }),
      more: { endOfList: true },
    }),
  ],
  'nobody-coming': [['SeatingEmptySearch', '176, 179'], () => found('Williams')],
  'nobody-coming-keyboard': [
    ['SeatingEmptySearch', 209],
    (language) => ({
      pad: found('Williams'),
      more: { start: { ...startOf('no-plan', language), typing: 'search' } },
    }),
  ],
  'unsure-included': [
    ['SeatingEmptySearch', '177, 180'],
    () => padPlayed(found('Williams'), INCLUDE),
  ],
  nobody: [['SeatingEmptySearch', '178, 181'], () => found('Xavier', true)],
  'no-reply-included': [null, () => padPlayed(found('Nadia'), INCLUDE)],
  both: [['SeatingRefined', 6], () => found('Obi')],
  'seat-lost': [
    ['SeatingRefined', 7],
    () => padPlayed(meanwhile(found('Marta'), leaves(MARTA)), showSeat(MARTA)),
  ],
  'room-filtered': [['SeatingRefined', 8], () => padPlayed(room(), BY_THE_GARDEN)],
  'show-filtered': [
    ['SeatingRefined', 9],
    () => padPlayed(found('Marta'), BY_THE_GARDEN, showSeat(MARTA)),
  ],
  'chair-picked': [
    ['SeatingRefined', 10],
    () => padPlayed(room(), near(3), { pad: 'seatAGuest', chair: chair(3, 9) }),
  ],
  'chair-seated': [
    ['SeatingRefined', 11],
    () => padPlayed(room(), near(3), { pad: 'seatAGuest', chair: chair(3, 9) }, pick(AMAKA)),
  ],
  'held-chair': [
    ['SeatingRefined', 12],
    () => padPlayed(room(), SEAT, SHUT, near(5), tapChair(5, 8)),
  ],
  unusable: [
    ['SeatingRefined', 13],
    () => padPlayed(room(), SEAT, SHUT, near(10), tapChair(10, 10)),
  ],
  apart: [['SeatingRefined', 14], apart],
  undone: [['SeatingRefined', 15], () => padPlayed(swapped(), { act: 'undo' })],
  'undo-late': [null, swappedLate],
  'undo-refused': [['SeatingOpenPoints', '1, 4'], refusedUndo],
  'current-seats': [['SeatingOpenPoints', '2, 5'], () => reviewed()],
  'current-shown': [['SeatingOpenPoints', 3], () => padPlayed(reviewed(), showSeat(MARTA))],
  'current-removed': [null, () => reviewed(without(HALIMA))],
  'current-unseated': [null, () => reviewed(leaves(MARTA))],
  'current-moved': [null, () => meanwhile(reviewed(), putIn(MARTA, [table(8), 1]))],
  'space-made': [['SeatingOpenPoints', '9, 11'], spaceMade],
  'space-room': [['SeatingOpenPoints', 10], () => padPlayed(spaceMade(), { pad: 'shut' })],
  'seat-failed': [
    ['SeatingRefined', 17],
    () => {
      const pad = padPlayed(guests(), pick(AMAKA));

      return padPlayed(
        { ...pad, floor: { ...pad.floor, mishap: 'fails' } },
        { act: 'seatAt', chair: chair(3, 9) },
      );
    },
  ],
  'pick-cleared': [
    ['SeatingRefined', 18],
    () =>
      padPlayed(
        colleagueIn(padPlayed(room(), near(3), { pad: 'seatAGuest', chair: chair(3, 9) }, OFF)),
        { act: 'online', online: true },
      ),
  ],
  view: [['SeatingRefinedPlan', 1], () => room(WEDDING, { may: VIEW_ONLY })],
  'view-seat': [
    ['SeatingRefinedPlan', 2],
    () => padPlayed(room(WEDDING, { may: VIEW_ONLY }), TRAY, search('Marta'), showSeat(MARTA)),
  ],
  'view-nobody-coming': [
    null,
    () => padPlayed(room(WEDDING, { may: VIEW_ONLY }), TRAY, search('Williams')),
  ],
  offline: [['SeatingRefinedPlan', 3], () => padPlayed(room(), OFF)],
  empty: [
    ['SeatingRefinedPlan', 4],
    () =>
      room({
        ...startedPlan('empty', { roomName: 'Main hall', widthCm: 2400, lengthCm: 1800 }, GUESTS),
        features: WEDDING.features,
      }),
  ],
  loading: [['SeatingRefinedPlan', 5], () => room(WEDDING, { reading: 'loading' })],
  'not-loaded': [['SeatingRefinedPlan', 6], () => room(WEDDING, { reading: 'failed' })],
  start: [['SeatingRefinedPlan', 7], shared('start')],
  presets: [['SeatingRefinedPlan', 8], shared('presets')],
  'presets-closed': [['SeatingRefinedPlan', 9], shared('presets-closed')],
  'preset-chosen': [
    ['SeatingRefinedPlan', 10],
    (language) => {
      const { written } = sizesIn(speechIn(language), 'metric');

      return padPlayed(shared('presets-closed')(language).pad, {
        act: 'preset',
        preset: PRESETS[2],
        written,
      });
    },
  ],
  'size-edited': [
    ['SeatingRefinedPlan', 11],
    (language) => {
      const { written } = sizesIn(speechIn(language), 'metric');

      const { pad, more } = shared('presets-closed')(language);

      return {
        pad: padPlayed(
          pad,
          { act: 'preset', preset: PRESETS[2], written },
          { act: 'draft', draft: { length: '26' } },
        ),
        more: { start: { ...more.start, typing: 'length' } },
      };
    },
  ],
  'settings-in-feet': [
    ['SeatingRefinedPlan', 12],
    (language) => ({
      pad: settingsIn(language, 'us'),
      more: { start: { ...startOf('no-plan', language), presetsOpen: true } },
    }),
  ],
  'row-and-seat': [null, () => padPlayed(room(WITH_ROW_AND_SEAT), TRAY, search('Nnamdi'))],
  'everyone-undecided': [
    null,
    () => padPlayed(room(EVERYONE_SEATED), TRAY, { act: 'filter', filter: { unsure: true } }),
  ],
  'here-now-tables-first': [
    null,
    (language) => ({
      pad: padPlayed(padOf(onTheDay(EVERYONE_SEATED)), view('tables')),
      more: { start: { ...startOf('no-plan', language), live: WALKS_IN } },
    }),
  ],
  'here-now-list-last': [
    null,
    (language) => ({
      pad: padPlayed(padOf(onTheDay(WALKED_IN)), view('list')),
      more: { start: { ...startOf('no-plan', language), live: SEATED_AWAY } },
    }),
  ],
  'crowd-500': [null, () => padPlayed(room(crowd(500)), TRAY)],
  'crowd-1000': [null, () => padPlayed(room(crowd(1000)), TRAY)],
} as const satisfies Readonly<Record<string, readonly [Board, Made]>>;

function shared(state: StateKey) {
  return (language: Language) => {
    const start = startOf(state, language);

    return { pad: padOf(start.floor), more: { start } };
  };
}

export type PadKey = keyof typeof DRAWN;
export const PAD_KEYS = Object.keys(DRAWN) as PadKey[];

export function padKeyOf(value: string | undefined): PadKey | null {
  return PAD_KEYS.find((key) => key === value) ?? null;
}

export function padBoardOf(state: PadKey): Board {
  return DRAWN[state][0];
}

export function padStartIn(floor: Floor): PadStart {
  const start = startIn({ ...floor, tray: false });

  return { start, pad: padOf(start.floor), carried: null, endOfList: false };
}

/** A state only the phone's boards have opens here as the same plan, so no link is a dead end. */
export function padStartOf(state: string | undefined, language: Language): PadStart {
  const key = padKeyOf(state);
  const plain = { start: startOf('no-plan', language), carried: null, endOfList: false };
  if (key == null) {
    const start = startOf(stateKeyOf(state), language);
    const { floor } = start;
    const sheet = floor.sheet?.kind === 'start' ? floor.sheet : null;

    return { ...plain, start, pad: padOf({ ...floor, sheet }) };
  }
  const made = (DRAWN[key] as readonly [Board, Made])[1](language);

  return 'pad' in made ? { ...plain, ...made.more, pad: made.pad } : { ...plain, pad: made };
}

const LOOKS_ONLY: readonly PadKey[] = ['view', 'view-seat', 'view-nobody-coming'];

export function padLooksOnly(state: string | undefined): boolean {
  return LOOKS_ONLY.some((key) => key === state);
}
