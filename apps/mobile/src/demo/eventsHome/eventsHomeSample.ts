import type { EventState, EventType } from '@soirely/domain';

import {
  type Booking,
  ENGAGEMENT,
  GALA,
  IRETI,
  MATEO,
  NGOZI,
  PARTY,
  REUNION,
  SIMI,
  WEDDING,
} from '../bookings.ts';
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

/** An event's cover ends at its row's own colour and no lighter, so white is read on a chip there under the drawn shade. */
export const COVERS: Readonly<Record<string, readonly [string, string, string]>> = {
  [EMERALD[0]]: ['#086B4F', '#0A7558', EMERALD[0]],
  [AMBER[0]]: ['#A8440A', '#B84C0B', AMBER[0]],
  [BLUE[0]]: ['#17369A', '#193BA8', BLUE[0]],
  [ROSE[0]]: ['#8B1848', '#981A4F', ROSE[0]],
  [TEAL[0]]: ['#095162', '#0A586B', TEAL[0]],
};

const ASHCOMBE = ['The Ashcombe Rooms', 'London'] as const;
const CALLOWAY = ['Calloway House', 'London'] as const;
const MARLOWE = ['Marlowe Hall', 'London'] as const;
const FERNBANK = ['Fernbank Rooms', 'Leeds'] as const;
const BRENNAN = ['St Brennan’s Hall', 'Manchester'] as const;
const STUDIO = ['Ire Events studio', 'London'] as const;

const ADAEZE = 'Adaeze Okafor';
const TUNDE = 'Tunde Bakare';
const IRETI_BALOGUN = 'Ireti Balogun';
const HALDEN = 'Halden Bank Events Committee';
const LONG_HOST = 'Oluwaseun Adebayo-Williams and family';

type Rest = Partial<ListEvent>;

const booked = (
  id: string,
  name: string,
  [venue, city]: readonly [string, string],
  [startsAt, endsAt]: readonly [string, string],
): Booking => ({ id, name, startsAt, endsAt, venue, city });

function event(
  booked: Booking,
  type: EventType,
  colours: readonly [string, string],
  hosts: readonly string[],
  rest: Rest = {},
) {
  return (held: Rest = {}): ListEvent => ({
    ...booked,
    type,
    hosts,
    colours,
    zone: LONDON,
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

const wedding = event(WEDDING, 'wedding', VIOLET, [ADAEZE, TUNDE], { run: WEDDING_RUN });

const birthday = event(IRETI, 'birthday', EMERALD, [IRETI_BALOGUN], {
  people: { invited: 60, coming: 31, waiting: 22 },
  arrivals: [
    ['2026-10-30T19:20:00Z', 14],
    ['2026-10-30T20:05:00Z', 26],
    ['2026-10-30T21:10:00Z', 29],
  ],
});

const party = event(PARTY, 'corporate', BLUE, [TUNDE], {
  due: [
    dueOn('picksClose', '2026-11-10'),
    dueOn('repliesClose', '2026-11-13'),
    dueOn('finalNumbers', '2026-11-21'),
  ],
});

const engagement = event(ENGAGEMENT, 'engagement', AMBER, [LONG_HOST], { status: 'draft' });

const renewal = event(
  booked('evt-renewal-1', 'Kemi & Jide’s vow renewal', FERNBANK, [
    '2026-10-17T14:00:00Z',
    '2026-10-17T21:00:00Z',
  ]),
  'anniversary',
  TEAL,
  [LONG_HOST],
  { status: 'draft' },
);

const openEvening = event(
  booked('evt-open-evening-1', 'Ire Events open evening', STUDIO, [
    '2026-11-14T18:00:00Z',
    '2026-11-14T21:00:00Z',
  ]),
  'corporate',
  ROSE,
  [TUNDE],
  {
    people: { invited: 0, coming: 0, waiting: 0 },
    arrivals: [[at('2026-11-14', '18:40'), 37]],
  },
);

const dinner = event(
  booked('evt-halden-dinner-1', 'Halden Bank client dinner', MARLOWE, [
    '2026-11-05T18:30:00Z',
    '2026-11-05T23:00:00Z',
  ]),
  'corporate',
  TEAL,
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
  booked: Booking;
  type: EventType;
  colours: readonly [string, string];
  host: string;
  /** Invited, coming in the end, and there; nobody was at one called off. */
  came?: readonly [invited: number, coming: number, there: number];
  calledOff?: string;
}

/** One whose hours nothing shows. */
const onDay = (id: string, name: string, day: string, where: readonly [string, string]): Booking =>
  booked(`evt-past-${id}`, name, where, [`${day}T14:00:00Z`, `${day}T21:00:00Z`]);

const FINISHED: readonly Finished[] = [
  {
    booked: NGOZI,
    type: 'wedding',
    colours: ROSE,
    host: TUNDE,
    came: [180, 164, 157],
  },
  {
    booked: MATEO,
    type: 'engagement',
    colours: AMBER,
    host: IRETI_BALOGUN,
    came: [74, 61, 58],
  },
  {
    booked: GALA,
    type: 'gala',
    colours: TEAL,
    host: HALDEN,
    came: [240, 206, 189],
  },
  {
    booked: REUNION,
    type: 'party',
    colours: AMBER,
    host: LONG_HOST,
    calledOff: '2026-09-09',
  },
  {
    booked: SIMI,
    type: 'baby_shower',
    colours: VIOLET,
    host: ADAEZE,
    came: [38, 31, 30],
  },
  {
    booked: onDay('kemi', 'Mama Kemi at 70', '2026-08-22', CALLOWAY),
    type: 'birthday',
    colours: ROSE,
    host: LONG_HOST,
    came: [120, 104, 99],
  },
  {
    booked: onDay('chidi', 'Chidi & Amaka’s anniversary', '2026-07-18', MARLOWE),
    type: 'anniversary',
    colours: AMBER,
    host: ADAEZE,
    came: [66, 55, 52],
  },
  {
    booked: onDay('northfield', 'Northfield summer conference', '2026-06-27', MARLOWE),
    type: 'conference',
    colours: VIOLET,
    host: HALDEN,
    calledOff: '2026-06-22',
  },
  {
    booked: onDay('communion', 'Lucía’s first communion', '2026-06-13', BRENNAN),
    type: 'religious',
    colours: TEAL,
    host: IRETI_BALOGUN,
    came: [58, 49, 47],
  },
  {
    booked: onDay('funmi', 'Funmi & Dele’s wedding', '2026-05-23', ASHCOMBE),
    type: 'wedding',
    colours: ROSE,
    host: TUNDE,
    came: [210, 188, 181],
  },
  {
    booked: onDay('joseph', 'Remembering Papa Joseph', '2026-03-14', BRENNAN),
    type: 'memorial',
    colours: VIOLET,
    host: LONG_HOST,
    came: [95, 83, 79],
  },
  {
    booked: onDay('new-year', 'Ire Events new year party', '2026-01-17', STUDIO),
    type: 'corporate',
    colours: AMBER,
    host: TUNDE,
    came: [130, 92, 84],
  },
  {
    booked: onDay('last-year', 'Ire Events end-of-year party', '2025-12-20', MARLOWE),
    type: 'corporate',
    colours: TEAL,
    host: TUNDE,
    came: [125, 101, 93],
  },
];

const PAST: readonly ListEvent[] = FINISHED.map(
  ({ booked: was, type, colours, host, came, calledOff }) =>
    event(was, type, colours, [host], {
      status: 'ended',
      ...(came != null && {
        people: { invited: came[0], coming: came[1], waiting: 0 },
        arrivals: [[was.endsAt, came[2]]],
      }),
      ...(calledOff != null && { concludedAt: `${calledOff}T10:00:00Z` }),
    })(),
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

const birthdayOver = birthday({ people: { invited: 60, coming: 31, waiting: 0 } });

const rest = [openEvening(), partyInvited, engagement(), birthdayOver, ...PAST];

export const WEDDING_ON = [weddingOn(), ...rest];
export const TWO_ON = [weddingOn(), dinner(), ...rest];

/** The dinner runs past midnight, with its guests' figures last read at 01:00. */
export const PAST_MIDNIGHT = [
  weddingOn(),
  dinner({
    endsAt: at(FRIDAY, '02:00'),
    run: [...DINNER_RUN, item(FRIDAY, '00:15', 'Last dances', 75, ['00:15', '01:30'])],
  }),
  ...rest,
];

const NORTHFIELD = 'Northfield events team';
const CLOSING_DAY = '2026-10-01';

const retreat = event(
  booked('evt-halden-retreat-1', 'Halden Bank leadership retreat', FERNBANK, [
    '2026-09-28T08:00:00Z',
    '2026-10-02T15:00:00Z',
  ]),
  'corporate',
  TEAL,
  [HALDEN],
  {
    people: { invited: 48, coming: 44, waiting: 1 },
    arrivals: [[at('2026-09-28', '09:00'), 43]],
    run: [item(CLOSING_DAY, '09:00', 'Morning walk', 60)],
  },
);

const conference = event(
  booked('evt-northfield-autumn-1', 'Northfield autumn conference', MARLOWE, [
    '2026-09-29T08:00:00Z',
    '2026-10-01T16:00:00Z',
  ]),
  'conference',
  VIOLET,
  [NORTHFIELD],
  {
    people: { invited: 140, coming: 126, waiting: 4 },
    arrivals: [[at('2026-09-29', '09:00'), 117]],
    run: [item(CLOSING_DAY, '08:30', 'Closing talks', 120)],
  },
);

/** Wednesday 30 September is the longest a day of this year is written in the four languages. */
export const SINCE_WEDNESDAY = [
  retreat(),
  conference(),
  weddingPlanned,
  engagement(),
  ...PAST.filter(({ endsAt }) => endsAt < CLOSING_DAY),
];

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
