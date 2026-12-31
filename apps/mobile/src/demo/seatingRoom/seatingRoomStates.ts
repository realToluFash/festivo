import type { MeasurementSystem, SeatingPlan } from '@soirely/api-client';

import { openingTab, withoutSeat } from '../../kit/seatingList.ts';
import { inOrder } from './hereNow.ts';
import { type Act, type Floor, NO_FILTER, type Side, acted, answered } from './seatingRoomFlow.ts';
import {
  type Placement,
  PRESETS,
  type Rights,
  deskOf,
  seatGuest,
  startedPlan,
} from './seatingRoomRules.ts';
import {
  ALL_RIGHTS,
  COLLEAGUES_ROOM,
  EVERYONE_SEATED,
  FULL_ROOM,
  GUESTS,
  HERE,
  LUCIA,
  NEEDS_LEAD,
  ON_THE_DAY,
  PHONE_ROOM,
  SAVED_NEEDS,
  SMALL_ROOM,
  WEDDING,
  WITH_ROW_AND_SEAT,
  arrives,
  companionId,
  crowd,
  guestId,
  hereId,
  leavesAgain,
  phonePlan,
  table,
} from './seatingRoomSample.ts';
import { type Language, sizesIn, speechIn, tableNamed } from './seatingRoomWords.ts';
import { rowsOf } from './seatingRoomRows.ts';
import { changeTable } from './seatingRoomTables.ts';

/** `past`: at the tables, on past their filters. */
export type OpensAt = 'top' | 'tray' | 'tabs' | 'past' | 'end';

export interface Start {
  floor: Floor;
  opensAt: OpensAt;
  presetsOpen: boolean;
  typing: Side | 'search' | null;
  /** With a sheet over the page there is nothing to pull, so its connection comes back by itself. */
  returnsAfterMs: number | null;
  /** What another device does while the page is open, a few seconds in. */
  live: ((plan: SeatingPlan) => SeatingPlan) | null;
}

const RETURNS_MS = 20_000;
const VIEW_ONLY: Rights = { manageSeating: false, manageGuests: false };
const SEATING_ONLY: Rights = { manageSeating: true, manageGuests: false };

const AMAKA = 'Amaka Eze';
const PARTY = 'Adebayo Ogunlesi';
const MARTA = 'Marta Silva';
const HALIMA = 'Halima Yusuf';
const ADAORA = 'Adaora Nnamdi';

export function floorOf(plan: SeatingPlan | null, more: Partial<Floor> = {}): Floor {
  return {
    reading: 'ready',
    plan,
    server: plan == null ? null : deskOf(plan),
    guests: [...GUESTS],
    may: ALL_RIGHTS,
    needs: SAVED_NEEDS,
    system: 'metric',
    online: true,
    mishap: null,
    asked: 0,
    sending: null,
    tray: plan != null && withoutSeat(plan.guests).coming === 0,
    filter: NO_FILTER,
    tab: plan == null ? 'all' : openingTab(rowsOf(plan)),
    here: null,
    picked: null,
    fromHere: false,
    chair: null,
    short: null,
    swap: null,
    sheet: null,
    failed: null,
    said: null,
    marks: [],
    ...more,
  };
}

/** A page that opens on this floor from its top, with nothing open over it. */
export function startIn(floor: Floor): Start {
  return {
    floor,
    opensAt: 'top',
    presetsOpen: false,
    typing: null,
    returnsAfterMs: null,
    live: null,
  };
}

/** Each press with the server's answer to it, so a state is one a member can reach. */
export function played(floor: Floor, ...acts: readonly Act[]): Floor {
  return acts.reduce((now, act) => answered(acted(now, act), tableNamed('en')), floor);
}

/** A colleague's change: the server has it, this phone has yet to hear. */
export function elsewhere(floor: Floor, change: (plan: SeatingPlan) => SeatingPlan): Floor {
  const { server } = floor;

  return server == null ? floor : { ...floor, server: { ...server, plan: change(server.plan) } };
}

export function putIn(name: string, chair: readonly [table: string, seat: number]) {
  const placement: Placement = {
    guestId: hereId(name),
    placeId: chair[0],
    chair: chair[1],
    alone: true,
  };

  return (plan: SeatingPlan): SeatingPlan => {
    const answer = seatGuest(plan, placement);
    if (answer.kind !== 'done') throw new Error(`${name} cannot sit there: ${answer.kind}`);

    return answer.plan;
  };
}

/** A colleague takes them off the guest list. */
export function without(name: string) {
  return (plan: SeatingPlan): SeatingPlan => ({
    ...plan,
    guests: plan.guests.filter((guest) => guest.id !== guestId(name)),
  });
}

export function leaves(name: string) {
  return (plan: SeatingPlan): SeatingPlan => ({
    ...plan,
    guests: plan.guests.map((guest) =>
      guest.id === guestId(name) ? { ...guest, seat: null } : guest,
    ),
  });
}

const pick = (name: string): Act => ({ act: 'pick', guestId: guestId(name) });
const seatHere = (n: number): Act => ({ act: 'seatHere', placeId: table(n) });
const seats = (n: number): Act => ({ act: 'seats', placeId: table(n) });
const seatAGuest = (seat: number): Act => ({ act: 'seatAGuest', seat });
const search = (typed: string, unsure = false): Act => ({
  act: 'filter',
  filter: { search: typed, unsure },
});
const written = (language: Language, system: MeasurementSystem = 'metric') =>
  sizesIn(speechIn(language), system).written;
const typed = (width: string, length: string): Act => ({
  act: 'draft',
  draft: { name: 'Main hall', width, length },
});
const restaurant = (language: Language, system?: MeasurementSystem): Act => ({
  act: 'preset',
  preset: PRESETS[1],
  written: written(language, system),
});
const STARTS: Act = { act: 'startPlan' };
const start = (language: Language): Act => ({ act: 'start', locale: language });
const ADDS: Act = { act: 'openAdd' };
const ROUND: Act = { act: 'add', shape: 'round' };
const TRAY: Act = { act: 'tray', open: true };
const INCLUDE: Act = { act: 'filter', filter: { unsure: true } };
const OFF: Act = { act: 'online', online: false };
const HEARD: Act = { act: 'heard' };
const SEAT_TEN: Act = { act: 'seatAt', chair: { kind: 'table', id: table(3), seat: 10 } };

const wedding = () => floorOf(WEDDING);
const withTray = () => played(wedding(), TRAY);
const amakaIn = () => played(withTray(), pick(AMAKA), seatHere(3), HEARD);
const found = (floor: Floor, name: string, unsure = false) =>
  played(floor, TRAY, search(name, unsure));
const swapping = () => played(amakaIn(), { act: 'move', guestId: guestId(HALIMA) }, seats(3));
const swapped = () =>
  played(swapping(), { act: 'askSwap', otherId: guestId(MARTA) }, { act: 'swap' });
const swappedLate = () => elsewhere(swapped(), putIn(MARTA, [table(5), 9]));
const refusedUndo = () => played(swappedLate(), { act: 'undo' });
const reviewed = (change?: (plan: SeatingPlan) => SeatingPlan) =>
  played(change == null ? refusedUndo() : elsewhere(refusedUndo(), change), { act: 'review' });
const needsPicked = (may = ALL_RIGHTS) =>
  played(floorOf(WEDDING, { may }), TRAY, search('Williams', true), pick(NEEDS_LEAD));

function withSpace(plan: SeatingPlan): SeatingPlan {
  const made = changeTable(plan, table(3), { wheelchairSpaces: [10] });

  return made.kind === 'done' ? made.plan : plan;
}
const party = () => played(amakaIn(), pick(PARTY), seatHere(5), { act: 'tab', tab: 'full' });
const raced = (floor: Floor) => elsewhere(floor, putIn(ADAORA, [table(3), 9]));
const onFull = () => played(found(wedding(), 'Marta'), { act: 'tab', tab: 'full' });

function apart(): Floor {
  const beside = [
    [ADAORA, 6],
    ['Anjali Mehta', 7],
    ['Ayodele Fashola', 9],
    ['Ifeanyi Obi', 10],
  ] as const;
  const plan = beside.reduce((now, [name, seat]) => putIn(name, [table(6), seat])(now), WEDDING);

  return played(floorOf(plan), seats(6), seatAGuest(5), pick('Alhaji Musa Bello'), {
    act: 'tab',
    tab: 'full',
  });
}

/** From the opening of check-in: whoever is through the door without a seat stands in Here now, in the order they came. */
export function onTheDay(plan: SeatingPlan = ON_THE_DAY, more: Partial<Floor> = {}): Floor {
  return floorOf(plan, { tray: false, here: inOrder(plan, []), ...more });
}

export const pickHere = (name: string): Act => ({ act: 'pick', guestId: hereId(name), here: true });
export const WALKED_IN: SeatingPlan = arrives(HERE.WALK_IN, '18:03')(EVERYONE_SEATED);
export const WALKS_IN = arrives(HERE.WALK_IN, '18:03');
export const SEATED_AWAY = putIn(HERE.WALK_IN, [table(9), 9]);
const SOMEBODY_ELSE = arrives(guestId('Peter Igwe'), '18:09');
const inNeed = () =>
  [arrives(guestId(NEEDS_LEAD), '17:49'), arrives(companionId(NEEDS_LEAD), '17:49')].reduce(
    (plan, arrival) => arrival(plan),
    ON_THE_DAY,
  );
const luciaIn = () => played(onTheDay(), pickHere(LUCIA), seatHere(3));

/** The board a state was drawn on, and its screen there, or its screens. */
export type Board = readonly [name: string, screen: number | string] | null;

const DRAWN = {
  'no-plan': [['SeatingPhone', 1], () => floorOf(null)],
  start: [['SeatingPhone', 2], () => played(floorOf(null), STARTS)],
  'start-errors': [
    ['SeatingPhone', 3],
    (language) => played(floorOf(null), STARTS, typed('', '600'), start(language)),
  ],
  presets: [
    ['SeatingPhone', 4],
    (language) => played(floorOf(null), STARTS, typed(written(language)(750), '12')),
  ],
  'preset-chosen': [
    ['SeatingPhone', 5],
    (language) =>
      played(floorOf(null), STARTS, typed(written(language)(750), '12'), restaurant(language)),
  ],
  'presets-in-feet': [
    ['SeatingPhone', 6],
    () => played(floorOf(null, { system: 'us' }), STARTS, typed('', '')),
  ],
  'size-edited': [
    ['SeatingPhone', 7],
    (language) =>
      played(floorOf(null), STARTS, typed('', ''), restaurant(language), typed('10', '16')),
  ],
  'preset-in-feet': [
    ['SeatingPhone', 8],
    (language) =>
      played(floorOf(null, { system: 'us' }), STARTS, typed('', ''), restaurant(language, 'us')),
  ],
  'start-offline': [
    ['SeatingPhone', 9],
    () => played(floorOf(null), STARTS, typed('10', '15'), OFF),
  ],
  'start-failed': [
    ['SeatingPhone', 10],
    (language) =>
      played(floorOf(null, { mishap: 'fails' }), STARTS, typed('10', '15'), start(language)),
  ],
  'view-no-plan': [['SeatingPhone', 11], () => floorOf(null, { may: VIEW_ONLY })],
  empty: [['SeatingPhone', 12], () => floorOf(phonePlan(0))],
  add: [['SeatingPhone', 13], () => played(floorOf(phonePlan(0)), ADDS)],
  added: [['SeatingPhone', 14], () => played(floorOf(phonePlan(2)), ADDS, ROUND), 'tray'],
  'no-fit': [['SeatingPhone', 15], () => played(floorOf(phonePlan(1, SMALL_ROOM)), ADDS, ROUND)],
  'table-failed': [
    ['SeatingPhone', 16],
    () => played(floorOf(phonePlan(3), { mishap: 'lost' }), ADDS, ROUND),
  ],
  'colleague-first': [
    ['SeatingPhone', 17],
    (language) =>
      played(
        floorOf(null, { server: deskOf(startedPlan('colleague', COLLEAGUES_ROOM, GUESTS)) }),
        STARTS,
        typed('10', '15'),
        start(language),
      ),
  ],
  picked: [['SeatingPhone', 18], () => played(withTray(), pick(AMAKA)), 'tray'],
  plan: [['SeatingOpenPointsMore', 19], wedding],
  'seat-here': [['SeatingOpenPointsMore', 20], () => played(withTray(), pick(AMAKA)), 'tabs'],
  seated: [['SeatingPhone', 20], () => played(withTray(), pick(AMAKA), seatHere(3)), 'tabs'],
  seats: [
    ['SeatingPhone', 21],
    () => played(withTray(), pick(AMAKA), seatHere(3), seats(3)),
    'tabs',
  ],
  view: [
    ['SeatingPhone', 22],
    () => played(floorOf(WEDDING, { may: VIEW_ONLY }), { act: 'tab', tab: 'all' }),
  ],
  offline: [['SeatingPhone', 23], () => raced(played(wedding(), OFF)), 'end'],
  needs: [['SeatingMore', 14], () => needsPicked(), 'tray'],
  'needs-away': [['SeatingOpenPointsMore', 16], () => needsPicked(), 'past'],
  'needs-shown': [
    ['SeatingOpenPointsMore', 17],
    () => played(needsPicked(), { act: 'needs' }),
    'past',
  ],
  'party-short': [['SeatingMore', 15], () => played(amakaIn(), pick(PARTY)), 'tabs'],
  'party-seated': [['SeatingMore', 16], party, 'tabs'],
  'empty-chair': [
    ['SeatingMore', 17],
    () => ({ ...played(amakaIn(), seats(3)), marks: [] }),
    'tabs',
  ],
  'last-chair': [['SeatingMore', 18], () => played(amakaIn(), seats(3), seatAGuest(10)), 'tray'],
  swap: [
    ['SeatingMore', 19],
    () => played(swapping(), { act: 'askSwap', otherId: guestId(MARTA) }),
    'tabs',
  ],
  swapped: [['SeatingMore', 20], swapped, 'tabs'],
  'taken-first': [
    ['SeatingMore', 21],
    () =>
      played(raced(played(withTray(), pick(AMAKA), seats(3))), {
        act: 'seatAt',
        chair: { kind: 'table', id: table(3), seat: 9 },
      }),
    'tabs',
  ],
  found: [['SeatingMore', 22], () => found(wedding(), 'Marta'), 'tray'],
  'show-seat': [
    ['SeatingMore', 23],
    () => played(found(wedding(), 'Marta'), { act: 'showSeat', guestId: guestId(MARTA) }),
    'tray',
  ],
  'everyone-seated': [['SeatingMore', 24], () => floorOf(EVERYONE_SEATED)],
  'needs-hidden': [['SeatingRefinedPhone', 1], () => needsPicked(SEATING_ONLY), 'tray'],
  'needs-hidden-tables': [['SeatingOpenPointsMore', 18], () => needsPicked(SEATING_ONLY), 'tabs'],
  'size-words': [
    ['SeatingRefinedPhone', 2],
    (language) => played(floorOf(null), STARTS, typed('wide', '15'), start(language)),
  ],
  'size-range': [
    ['SeatingRefinedPhone', 3],
    (language) =>
      played(
        floorOf(null, { system: 'us' }),
        STARTS,
        typed(written(language, 'us')(1000), written(language, 'us')(60960)),
        start(language),
      ),
  ],
  'start-keyboard': [
    ['SeatingRefinedPhone', 4],
    (language) => played(floorOf(null), STARTS, typed('10', ''), start(language)),
  ],
  'presets-closed': [
    ['SeatingRefinedPhone', 5],
    (language) => played(floorOf(null), STARTS, typed(written(language)(750), '12')),
  ],
  'full-room': [['SeatingRefinedPhone', 6], () => played(floorOf(FULL_ROOM), ADDS, ROUND)],
  'add-offline': [['SeatingRefinedPhone', 7], () => played(floorOf(phonePlan(3)), ADDS, OFF)],
  'nobody-coming': [['SeatingEmptySearch', 182], () => found(wedding(), 'Williams'), 'tray'],
  'unsure-included': [
    ['SeatingEmptySearch', 183],
    () => played(found(wedding(), 'Williams'), INCLUDE),
    'tray',
  ],
  nobody: [['SeatingEmptySearch', 184], () => found(wedding(), 'Xavier', true), 'tray'],
  'nobody-coming-keyboard': [
    ['SeatingEmptySearch', 185],
    () => found(wedding(), 'Williams'),
    'tray',
  ],
  'no-reply-included': [null, () => played(found(wedding(), 'Nadia'), INCLUDE), 'tray'],
  both: [['SeatingRefinedPhone', 9], () => found(wedding(), 'Obi'), 'tray'],
  'seat-lost': [
    ['SeatingRefinedPhone', 10],
    () =>
      played(elsewhere(found(wedding(), 'Marta'), leaves(MARTA)), {
        act: 'showSeat',
        guestId: guestId(MARTA),
      }),
    'tray',
  ],
  'show-filtered': [
    ['SeatingRefinedPhone', 11],
    () => played(onFull(), { act: 'showSeat', guestId: guestId(MARTA) }),
    'tray',
  ],
  back: [
    ['SeatingRefinedPhone', 12],
    () => played(onFull(), { act: 'showSeat', guestId: guestId(MARTA) }, { act: 'close' }),
    'tray',
  ],
  'view-search': [
    ['SeatingRefinedPhone', 13],
    () => played(found(floorOf(WEDDING, { may: VIEW_ONLY }), 'Marta'), { act: 'tab', tab: 'all' }),
  ],
  'view-nobody-coming': [
    null,
    () => found(floorOf(WEDDING, { may: VIEW_ONLY }), 'Williams'),
    'tray',
  ],
  'chair-picked': [
    ['SeatingRefinedPhone', 14],
    () => played(wedding(), seats(3), seatAGuest(9)),
    'tray',
  ],
  'party-chairs': [
    ['SeatingRefinedPhone', 15],
    () => played(party(), seats(5), { act: 'heard' }),
    'tabs',
  ],
  unusable: [['SeatingRefinedPhone', 16], () => played(wedding(), seats(10)), 'tabs'],
  apart: [['SeatingRefinedPhone', 17], apart, 'tabs'],
  'seat-failed': [
    ['SeatingRefinedPhone', 18],
    () => played({ ...withTray(), mishap: 'fails' }, pick(AMAKA), seatHere(3)),
    'tabs',
  ],
  'pick-cleared': [
    ['SeatingRefinedPhone', 19],
    () =>
      played(raced(played(wedding(), seats(3), seatAGuest(9), OFF)), {
        act: 'online',
        online: true,
      }),
    'tabs',
  ],
  undone: [['SeatingRefinedPhone', 20], () => played(swapped(), { act: 'undo' }), 'tabs'],
  'undo-late': [null, swappedLate, 'tabs'],
  'undo-refused': [['SeatingOpenPoints', 6], refusedUndo, 'tabs'],
  'current-seats': [['SeatingOpenPoints', 7], () => reviewed(), 'tabs'],
  'current-shown': [
    ['SeatingOpenPoints', 8],
    () => played(reviewed(), { act: 'showSeat', guestId: guestId(MARTA) }),
    'tabs',
  ],
  'current-removed': [['SeatingOpenPoints', '8a'], () => reviewed(without(HALIMA)), 'tabs'],
  'current-unseated': [['SeatingOpenPoints', '8a'], () => reviewed(leaves(MARTA)), 'tabs'],
  'current-moved': [null, () => elsewhere(reviewed(), putIn(MARTA, [table(8), 1])), 'tabs'],
  'space-seats': [
    ['SeatingOpenPoints', 12],
    () => ({
      ...played(floorOf(withSpace(WEDDING)), TRAY, pick(AMAKA), seatHere(3), HEARD, seats(3)),
      marks: [],
    }),
    'tabs',
  ],
  loading: [['SeatingRefinedPhone', 22], () => floorOf(WEDDING, { reading: 'loading' })],
  'not-loaded': [['SeatingRefinedPhone', 23], () => floorOf(WEDDING, { reading: 'failed' })],
  'undone-other': [
    ['SeatingRefinedPhone', 24],
    () => played(swapped(), { act: 'undo' }, { act: 'heard' }, seats(5)),
    'tabs',
  ],
  'undo-refused-other': [
    ['SeatingRefinedPhone', 25],
    () => played(refusedUndo(), { act: 'heard' }, seats(5)),
    'tabs',
  ],
  'view-empty': [
    ['SeatingRefinedPhone', 26],
    () => floorOf(phonePlan(0, PHONE_ROOM), { may: VIEW_ONLY }),
  ],
  'chair-failed': [
    null,
    () => played({ ...played(wedding(), seats(3), seatAGuest(9)), mishap: 'lost' }, pick(AMAKA)),
    'tabs',
  ],
  'guest-gone': [
    null,
    () =>
      played(elsewhere(played(withTray(), pick(AMAKA), OFF), without(AMAKA)), {
        act: 'online',
        online: true,
      }),
    'tabs',
  ],
  'row-and-seat': [null, () => found(floorOf(WITH_ROW_AND_SEAT), 'Nnamdi')],
  'here-now': [['HereNow', 'folded'], () => onTheDay()],
  'here-now-open': [['HereNow', 'open'], () => played(onTheDay(), TRAY)],
  'here-now-walk-in': [['HereNow', 'one walk-in'], () => onTheDay(WALKED_IN)],
  'here-now-picked': [['HereNow', 'a party picked'], () => played(onTheDay(), pickHere(PARTY))],
  'here-now-needs': [
    ['HereNow', 'access needs'],
    () => played(onTheDay(inNeed()), pickHere(NEEDS_LEAD)),
  ],
  'here-now-short': [
    ['HereNow', 'a table short by one'],
    () => played(luciaIn(), pickHere(PARTY), SEAT_TEN),
  ],
  'here-now-seated': [['HereNow', 'seated'], luciaIn],
  'here-now-first': [null, () => onTheDay(EVERYONE_SEATED)],
  'here-now-arrives': [
    ['HereNow-States', 'a new arrival'],
    () => played(onTheDay(), pickHere(PARTY)),
  ],
  'here-now-last': [['HereNow-States', 'the last seated'], () => onTheDay(WALKED_IN)],
  'here-now-taken': [
    ['HereNow-States', 'chair taken'],
    () =>
      played(raced(played(onTheDay(), pickHere(LUCIA))), {
        act: 'seatAt',
        chair: { kind: 'table', id: table(3), seat: 9 },
      }),
  ],
  'here-now-has-seat': [
    ['HereNow-States', 'already seated'],
    () =>
      played(
        elsewhere(played(onTheDay(), pickHere(HERE.WALK_IN)), putIn(HERE.WALK_IN, [table(7), 1])),
        seatHere(6),
      ),
  ],
  'here-now-not-coming': [
    ['HereNow-States', 'no longer eligible'],
    () =>
      played(
        elsewhere(played(onTheDay(), pickHere(HERE.NOT_COMING)), leavesAgain(HERE.NOT_COMING)),
        seatHere(6),
      ),
  ],
  'here-now-offline': [['HereNow-States', 'offline'], () => played(onTheDay(), OFF)],
  'here-now-view': [
    ['HereNow-States', 'view only'],
    () => onTheDay(ON_THE_DAY, { may: VIEW_ONLY }),
  ],
  'crowd-500': [null, () => floorOf(crowd(500))],
  'crowd-1000': [null, () => floorOf(crowd(1000))],
} as const satisfies Readonly<
  Record<string, readonly [board: Board, floor: (language: Language) => Floor, opensAt?: OpensAt]>
>;

export type StateKey = keyof typeof DRAWN;
export const STATE_KEYS = Object.keys(DRAWN) as StateKey[];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'no-plan';
}

export function phoneHas(value: string | undefined): boolean {
  return STATE_KEYS.some((key) => key === value);
}

export function stateHref(state: string): string {
  return `/demo/seating-room?state=${state}`;
}

export function boardOf(state: StateKey): Board {
  return DRAWN[state][0];
}

const LOOKS_ONLY: readonly StateKey[] = [
  'view-no-plan',
  'view',
  'view-search',
  'view-nobody-coming',
  'view-empty',
  'here-now-view',
];

export function looksOnly(state: StateKey): boolean {
  return LOOKS_ONLY.includes(state);
}

const TYPING: Partial<Record<StateKey, Side | 'search'>> = {
  'size-edited': 'length',
  'start-keyboard': 'length',
  'nobody-coming-keyboard': 'search',
};

const LIVE: Partial<Record<StateKey, (plan: SeatingPlan) => SeatingPlan>> = {
  'here-now-first': WALKS_IN,
  'here-now-arrives': SOMEBODY_ELSE,
  'here-now-last': SEATED_AWAY,
};

export function startOf(state: StateKey, language: Language): Start {
  const [, floor, opensAt = 'top'] = DRAWN[state] as readonly [
    unknown,
    (language: Language) => Floor,
    OpensAt?,
  ];

  return {
    floor: floor(language),
    opensAt,
    presetsOpen: state === 'presets' || state === 'presets-in-feet',
    typing: TYPING[state] ?? null,
    returnsAfterMs: state === 'start-offline' || state === 'add-offline' ? RETURNS_MS : null,
    live: LIVE[state] ?? null,
  };
}
