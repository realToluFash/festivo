import type { EventState, EventType } from '@soirely/domain';

import type { DeadlineKind, RunItem } from '../todayHome/todayHomeSample.ts';

const LONDON = 'Europe/London';

export interface People {
  invited: number;
  coming: number;
  waiting: number;
}

/** A deadline is kept by its day unless it is `timed`. */
export interface Due {
  kind: DeadlineKind;
  at: string;
  timed?: true;
}

export interface ListEvent {
  id: string;
  name: string;
  type: EventType;
  hosts: readonly string[];
  colours: readonly [string, string];
  startsAt: string;
  endsAt: string;
  zone: string;
  venue: string | null;
  city: string | null;
  status: EventState;
  concludedAt: string | null;
  /** Null where nobody has a guest list to read. */
  people: People | null;
  /** How many were in, from each hour on. */
  arrivals: readonly (readonly [at: string, count: number])[];
  due: readonly Due[];
  run: readonly RunItem[];
}

export const VIOLET = ['#5A3DF0', '#8A42C8'] as const;
const EMERALD = ['#0A7F5E', '#35B98A'] as const;
const BLUE = ['#1B3FB5', '#2A62E8'] as const;
const AMBER = ['#C2500C', '#E89A3C'] as const;
const ROSE = ['#A31C55', '#C73A74'] as const;
const TEAL = ['#0B5F73', '#12809A'] as const;

const ASHCOMBE = ['The Ashcombe Rooms', 'London'] as const;
const CALLOWAY = ['Calloway House', 'London'] as const;
const MARLOWE = ['Marlowe Hall', 'London'] as const;
const FERNBANK = ['Fernbank Rooms', 'Leeds'] as const;
const BRENNAN = ['St Brennan’s Hall', 'Manchester'] as const;
const STUDIO = ['Ire Events studio', 'London'] as const;

const ADAEZE = 'Adaeze Okafor';
const TUNDE = 'Tunde Bakare';
const IRETI = 'Ireti Balogun';
const HALDEN = 'Halden Bank Events Committee';
const LONG_HOST = 'Oluwaseun Adebayo-Williams and family';

type Rest = Partial<ListEvent>;

function event(
  id: string,
  name: string,
  type: EventType,
  colours: readonly [string, string],
  [startsAt, endsAt]: readonly [string, string],
  where: readonly [string, string] | null,
  hosts: readonly string[],
  rest: Rest = {},
) {
  return (held: Rest = {}): ListEvent => ({
    id,
    name,
    type,
    hosts,
    colours,
    startsAt,
    endsAt,
    zone: LONDON,
    venue: where?.[0] ?? null,
    city: where?.[1] ?? null,
    status: 'live',
    concludedAt: null,
    people: null,
    arrivals: [],
    due: [],
    run: [],
    ...rest,
    ...held,
  });
}

export const dueOn = (kind: DeadlineKind, day: string): Due => ({
  kind,
  at: day < '2026-10-25' ? `${day}T23:59:59+01:00` : `${day}T23:59:59Z`,
});

type Told = readonly [start?: string, end?: string];

function item(
  day: string,
  time: string,
  title: string,
  minutes: number,
  [start, end]: Told = [],
  fixedTime = false,
): RunItem {
  const at = (hour: string | undefined) => (hour == null ? null : `${day}T${hour}:00Z`);

  return {
    id: `${day}.${time}.${title}`,
    title,
    place: null,
    ownerName: null,
    planned: `${day}T${time}:00Z`,
    lengthMinutes: minutes,
    fixedTime,
    startedAt: at(start),
    endedAt: at(end),
  };
}

const THURSDAY = '2026-11-05';
const FRIDAY = '2026-11-06';

const WEDDING_RUN = [
  item(THURSDAY, '18:00', 'Welcome drinks', 60, ['18:00', '19:00']),
  item(THURSDAY, '19:30', 'Grand entrance', 20, ['19:30', '19:50']),
  item(THURSDAY, '19:50', 'Speeches', 30, ['19:50', '20:22']),
  item(THURSDAY, '20:30', 'First dance', 15, ['20:30', '20:45']),
  item(THURSDAY, '20:45', 'Cake cutting', 20, ['20:46', '21:04']),
  item(THURSDAY, '21:05', 'Dinner is served', 60, ['21:05', '22:05']),
  item(THURSDAY, '22:15', 'Fireworks', 15, ['22:15', '22:30'], true),
  item(FRIDAY, '13:00', 'Family lunch', 120, ['13:00', '15:00']),
  item(FRIDAY, '16:45', 'Family photographs', 45, ['16:45', '17:32']),
];

const DINNER_RUN = [
  item(THURSDAY, '18:30', 'Drinks reception', 75, ['18:30', '19:35']),
  item(THURSDAY, '19:45', 'Dinner is served', 120, ['19:45', '21:40']),
];

const at = (day: string, time: string) => `${day}T${time}:00Z`;

const wedding = event(
  'evt-wed-4',
  'Adaeze & Tunde’s wedding',
  'wedding',
  VIOLET,
  ['2026-11-05T17:00:00Z', '2026-11-07T15:00:00Z'],
  ASHCOMBE,
  [ADAEZE, TUNDE],
  { run: WEDDING_RUN },
);

const birthday = event(
  'evt-ireti-2',
  'Ireti at 40',
  'birthday',
  EMERALD,
  ['2026-10-30T19:00:00Z', '2026-10-31T23:00:00Z'],
  CALLOWAY,
  [IRETI],
  { people: { invited: 60, coming: 31, waiting: 22 } },
);

const party = event(
  'evt-party-2',
  'Ire Events end-of-year party',
  'corporate',
  BLUE,
  ['2026-11-28T19:00:00Z', '2026-11-28T23:30:00Z'],
  ['Villa Lucia', 'London'],
  [TUNDE],
  { due: [dueOn('picksClose', '2026-11-10'), dueOn('finalNumbers', '2026-11-21')] },
);

const engagement = event(
  'evt-draft-4',
  'Bisi & Kola’s engagement',
  'engagement',
  AMBER,
  ['2027-01-09T18:00:00Z', '2027-01-09T23:00:00Z'],
  null,
  [LONG_HOST],
  { status: 'draft' },
);

const renewal = event(
  'evt-renewal-1',
  'Kemi & Jide’s vow renewal',
  'anniversary',
  TEAL,
  ['2026-10-17T14:00:00Z', '2026-10-17T21:00:00Z'],
  FERNBANK,
  [LONG_HOST],
  { status: 'draft' },
);

const openEvening = event(
  'evt-open-evening-1',
  'Ire Events open evening',
  'corporate',
  ROSE,
  ['2026-11-14T18:00:00Z', '2026-11-14T21:00:00Z'],
  STUDIO,
  [TUNDE],
  {
    people: { invited: 0, coming: 0, waiting: 0 },
    arrivals: [[at('2026-11-14', '18:40'), 37]],
  },
);

const dinner = event(
  'evt-halden-dinner-1',
  'Halden Bank client dinner',
  'corporate',
  TEAL,
  ['2026-11-05T18:30:00Z', '2026-11-05T23:00:00Z'],
  MARLOWE,
  [HALDEN],
  {
    people: { invited: 62, coming: 52, waiting: 5 },
    arrivals: [
      [at(THURSDAY, '18:50'), 38],
      [at(THURSDAY, '19:12'), 41],
      [at(THURSDAY, '19:36'), 47],
    ],
    run: DINNER_RUN,
  },
);

interface Finished {
  id: string;
  name: string;
  type: EventType;
  colours: readonly [string, string];
  days: readonly [first: string, last?: string];
  where: readonly [string, string];
  host: string;
  /** Invited, coming in the end, and there; nobody was at one called off. */
  came?: readonly [invited: number, coming: number, there: number];
  calledOff?: string;
}

const FINISHED: readonly Finished[] = [
  {
    id: 'ngozi',
    name: 'Ngozi & Emeka’s wedding',
    type: 'wedding',
    colours: ROSE,
    days: ['2026-10-10'],
    where: ASHCOMBE,
    host: TUNDE,
    came: [180, 164, 157],
  },
  {
    id: 'mateo',
    name: 'Lucia & Mateo’s engagement',
    type: 'engagement',
    colours: AMBER,
    days: ['2026-09-26'],
    where: CALLOWAY,
    host: IRETI,
    came: [74, 61, 58],
  },
  {
    id: 'gala',
    name: 'Halden Bank autumn gala',
    type: 'gala',
    colours: TEAL,
    days: ['2026-09-18'],
    where: MARLOWE,
    host: HALDEN,
    came: [240, 206, 189],
  },
  {
    id: 'reunion',
    name: 'Okonkwo family reunion',
    type: 'party',
    colours: AMBER,
    days: ['2026-09-25', '2026-09-27'],
    where: FERNBANK,
    host: LONG_HOST,
    calledOff: '2026-09-09',
  },
  {
    id: 'simi',
    name: 'Baby shower for Simi',
    type: 'baby_shower',
    colours: VIOLET,
    days: ['2026-09-05'],
    where: FERNBANK,
    host: ADAEZE,
    came: [38, 31, 30],
  },
  {
    id: 'kemi',
    name: 'Mama Kemi at 70',
    type: 'birthday',
    colours: ROSE,
    days: ['2026-08-22'],
    where: CALLOWAY,
    host: LONG_HOST,
    came: [120, 104, 99],
  },
  {
    id: 'chidi',
    name: 'Chidi & Amaka’s anniversary',
    type: 'anniversary',
    colours: AMBER,
    days: ['2026-07-18'],
    where: MARLOWE,
    host: ADAEZE,
    came: [66, 55, 52],
  },
  {
    id: 'northfield',
    name: 'Northfield summer conference',
    type: 'conference',
    colours: VIOLET,
    days: ['2026-06-27'],
    where: MARLOWE,
    host: HALDEN,
    calledOff: '2026-06-22',
  },
  {
    id: 'communion',
    name: 'Lucía’s first communion',
    type: 'religious',
    colours: TEAL,
    days: ['2026-06-13'],
    where: BRENNAN,
    host: IRETI,
    came: [58, 49, 47],
  },
  {
    id: 'funmi',
    name: 'Funmi & Dele’s wedding',
    type: 'wedding',
    colours: ROSE,
    days: ['2026-05-23'],
    where: ASHCOMBE,
    host: TUNDE,
    came: [210, 188, 181],
  },
  {
    id: 'joseph',
    name: 'Remembering Papa Joseph',
    type: 'memorial',
    colours: VIOLET,
    days: ['2026-03-14'],
    where: BRENNAN,
    host: LONG_HOST,
    came: [95, 83, 79],
  },
  {
    id: 'new-year',
    name: 'Ire Events new year party',
    type: 'corporate',
    colours: AMBER,
    days: ['2026-01-17'],
    where: STUDIO,
    host: TUNDE,
    came: [130, 92, 84],
  },
  {
    id: 'last-year',
    name: 'Ire Events end-of-year party',
    type: 'corporate',
    colours: TEAL,
    days: ['2025-12-20'],
    where: MARLOWE,
    host: TUNDE,
    came: [125, 101, 93],
  },
];

const PAST: readonly ListEvent[] = FINISHED.map(
  ({ id, name, type, colours, days: [first, last = first], where, host, came, calledOff }) =>
    event(
      `evt-past-${id}`,
      name,
      type,
      colours,
      [`${first}T14:00:00Z`, `${last}T21:00:00Z`],
      where,
      [host],
      {
        status: 'ended',
        ...(came != null && {
          people: { invited: came[0], coming: came[1], waiting: 0 },
          arrivals: [[`${last}T21:00:00Z`, came[2]]],
        }),
        ...(calledOff != null && { concludedAt: `${calledOff}T10:00:00Z` }),
      },
    )(),
);

export const pastOf = (count: number): readonly ListEvent[] =>
  Array.from({ length: count }, (_, index) => {
    const one = PAST[index % PAST.length] as ListEvent;
    const years = Math.floor(index / PAST.length);
    if (years === 0) return one;
    const earlier = (day: string) => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;

    return {
      ...one,
      id: `${one.id}-${years}`,
      startsAt: earlier(one.startsAt),
      endsAt: earlier(one.endsAt),
      ...(one.concludedAt != null && { concludedAt: earlier(one.concludedAt) }),
    };
  });

const PLANNED = { invited: 142, coming: 96, waiting: 21 };

const birthdayPlanned = birthday({
  due: [dueOn('finalNumbers', '2026-10-22'), dueOn('shareTables', '2026-10-24')],
});

export const weddingPlanned = wedding({
  people: PLANNED,
  due: [
    dueOn('picksClose', '2026-10-24'),
    dueOn('repliesClose', '2026-10-26'),
    dueOn('finalNumbers', '2026-11-02'),
  ],
});

const AHEAD = [birthdayPlanned, weddingPlanned, party()];

export const PLANNING = [...AHEAD, engagement(), ...PAST];
export const TWO_DRAFTS = [...AHEAD, renewal(), engagement(), ...PAST];
export const PAUSED = [
  birthdayPlanned,
  weddingPlanned,
  party({ status: 'paused' }),
  engagement(),
  ...PAST,
];
export const PAUSED_FIRST = [
  { ...birthdayPlanned, status: 'paused' as const },
  weddingPlanned,
  party(),
  engagement(),
  ...PAST,
];
export const NO_DRAFTS = [...AHEAD, ...PAST];
export const NOTHING_FINISHED = [...AHEAD, engagement()];
export const ONE_DRAFT = [engagement(), ...PAST];
export const DRAFTS_ONLY = [renewal(), engagement(), ...PAST];

const THE_DAY = { invited: 142, coming: 118, waiting: 8 };

const weddingOn = (held: Rest = {}) =>
  wedding({
    people: THE_DAY,
    arrivals: [
      [at(THURSDAY, '17:25'), 12],
      [at(THURSDAY, '18:05'), 41],
      [at(THURSDAY, '19:00'), 96],
      [at(THURSDAY, '19:12'), 98],
      [at(THURSDAY, '19:35'), 104],
      [at(FRIDAY, '09:40'), 110],
      [at(FRIDAY, '16:20'), 112],
    ],
    ...held,
  });

const partyInvited = party({ people: { invited: 135, coming: 64, waiting: 65 } });

const birthdayOver = birthday({
  people: { invited: 60, coming: 31, waiting: 0 },
  arrivals: [['2026-10-31T23:00:00Z', 29]],
});

const rest = [openEvening(), partyInvited, engagement(), birthdayOver, ...PAST];

export const WEDDING_ON = [weddingOn(), ...rest];
export const TWO_ON = [weddingOn(), dinner(), ...rest];

/** Nobody is down as coming to the dinner and nobody is in, so its replies stand. */
export const NOBODY_COMING = [
  weddingOn(),
  dinner({ people: { invited: 62, coming: 0, waiting: 62 }, arrivals: [] }),
  ...rest,
];

export const OPEN_EVENING_ON = [
  openEvening(),
  party({
    people: { invited: 135, coming: 71, waiting: 57 },
    due: [dueOn('finalNumbers', '2026-11-21')],
  }),
  engagement(),
  weddingOn(),
  birthdayOver,
  ...PAST,
];

const LONGEST =
  'Welcome drinks on the terrace with the string quartet, canapés from the Lagos kitchen and the first photographs together';

export const CROWDED = [
  weddingOn({
    name: 'Adaeze Okonkwo-Bright & Tunde Bankole-Harrington’s wedding weekend',
    hosts: [ADAEZE, TUNDE, LONG_HOST],
    people: { invited: 1342, coming: 1118, waiting: 1008 },
    arrivals: [[at(THURSDAY, '18:05'), 1041]],
    run: WEDDING_RUN.map((one, index) => (index === 0 ? { ...one, title: LONGEST } : one)),
  }),
  dinner({
    name: 'Halden Bank client dinner for partners and their families',
    people: { invited: 1264, coming: 1130, waiting: 1002 },
    arrivals: [[at(THURSDAY, '18:50'), 1038]],
    run: DINNER_RUN.map((one, index) => (index === 0 ? { ...one, title: LONGEST } : one)),
  }),
  ...rest,
];

export const NOBODY_REPLIED = [
  birthday({ people: { invited: 25, coming: 0, waiting: 25 }, due: birthdayPlanned.due }),
  engagement(),
];
