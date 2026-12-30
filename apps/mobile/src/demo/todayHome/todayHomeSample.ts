import type { NightItem } from '@soirely/domain';

export type DeadlineKind =
  | 'repliesClose'
  | 'picksClose'
  | 'shareTables'
  | 'tablesShared'
  | 'finalNumbers'
  | 'kitchenChanges';

export interface Deadline {
  kind: DeadlineKind;
  at: string;
  /** False for one that is kept by its day, which stands until that day is over at the venue. */
  timed?: boolean;
}

export interface Guests {
  coming: number;
  replied: number;
  arrived?: number;
}

export interface HomeEvent {
  id: string;
  name: string;
  /** The two colours of its mark, and of Now while it is live. */
  colours: readonly [string, string];
  now?: readonly [string, string];
  startsAt: string;
  endsAt: string;
  zone: string;
  place: string | null;
  draft?: boolean;
  guests: Guests | null;
  deadlines: readonly Deadline[];
  run?: readonly RunItem[];
}

export type RunItem = NightItem;

const LONDON = 'Europe/London';

type Held = Pick<HomeEvent, 'name' | 'guests' | 'deadlines' | 'run' | 'startsAt' | 'endsAt'>;

function event(
  id: string,
  name: string,
  colours: readonly [string, string],
  [startsAt, endsAt]: readonly [string, string],
  rest: Partial<HomeEvent> = {},
) {
  return (held: Partial<Held> = {}): HomeEvent => ({
    id,
    name,
    colours,
    startsAt,
    endsAt,
    zone: LONDON,
    place: null,
    guests: null,
    deadlines: [],
    ...rest,
    ...held,
  });
}

export const wedding = event(
  'evt-wed-4',
  'Adaeze & Tunde’s wedding',
  ['#5A3DF0', '#8A42C8'],
  ['2026-11-05T17:00:00Z', '2026-11-07T15:00:00Z'],
  { place: 'The Ashcombe Rooms, London' },
);

export const birthday = event(
  'evt-ireti-2',
  'Ireti at 40',
  ['#0A7F5E', '#35B98A'],
  ['2026-10-30T19:00:00Z', '2026-10-31T23:00:00Z'],
);

export const party = event(
  'evt-party-2',
  'Ire Events end-of-year party',
  ['#1B3FB5', '#2A62E8'],
  ['2026-11-28T19:00:00Z', '2026-11-28T23:30:00Z'],
);

export const engagement = event(
  'evt-draft-4',
  'Bisi & Kola’s engagement',
  ['#C2500C', '#E89A3C'],
  ['2027-01-09T18:00:00Z', '2027-01-09T23:00:00Z'],
  { draft: true },
);

export const openEvening = event(
  'evt-open-evening-1',
  'Ire Events open evening',
  ['#A31C55', '#C73A74'],
  ['2026-11-14T18:00:00Z', '2026-11-14T21:00:00Z'],
  { place: 'Ire Events studio, London', now: ['#8A1C7C', '#A31C55'] },
);

const bookLaunch = event(
  'evt-book-launch-1',
  'Nkem’s book launch',
  ['#0A7F5E', '#35B98A'],
  ['2026-11-05T17:30:00Z', '2026-11-05T21:30:00Z'],
  { guests: { coming: 60, replied: 1, arrived: 23 } },
);

const day = (kind: DeadlineKind, on: string): Deadline => ({
  kind,
  at: on < '2026-10-25' ? `${on}T23:59:59+01:00` : `${on}T23:59:59Z`,
});

const PARTY_NEEDS = [day('finalNumbers', '2026-11-21'), day('shareTables', '2026-11-27')];

const onDay = (date: string, time: string) => `${date}T${time}:00Z`;

type Told = Pick<RunItem, 'startedAt' | 'endedAt'>;

function item(date: string, time: string, title: string, minutes: number, told: Told): RunItem {
  return {
    id: `${date}.${time}`,
    title,
    place: null,
    ownerName: null,
    planned: onDay(date, time),
    lengthMinutes: minutes,
    fixedTime: false,
    ...told,
  };
}

const THURSDAY = '2026-11-05';

const EVENING = [
  ['18:00', 'Welcome drinks', 60],
  ['19:30', 'Grand entrance', 20],
  ['19:50', 'Speeches', 30],
  ['20:30', 'First dance', 15],
  ['20:45', 'Cake cutting', 20],
  ['21:05', 'Dinner is served', 90],
] as const;

type Titles = Partial<Record<(typeof EVENING)[number][0], string>>;

export function eveningRun(
  gone: readonly (readonly [string, string?])[],
  titles: Titles = {},
): RunItem[] {
  return EVENING.map(([time, title, minutes], index) => {
    const [startedAt, endedAt] = gone[index] ?? [];

    return item(THURSDAY, time, titles[time] ?? title, minutes, {
      startedAt: startedAt == null ? null : onDay(THURSDAY, startedAt),
      endedAt: endedAt == null ? null : onDay(THURSDAY, endedAt),
    });
  });
}

const FRIDAY = '2026-11-06';

const fridayRun = [
  item(FRIDAY, '13:00', 'Family lunch', 120, {
    startedAt: onDay(FRIDAY, '13:00'),
    endedAt: onDay(FRIDAY, '15:00'),
  }),
  item(FRIDAY, '16:00', 'River cruise', 90, {
    startedAt: onDay(FRIDAY, '16:00'),
    endedAt: onDay(FRIDAY, '17:30'),
  }),
];

/** Late into the first night: what is on was started twenty minutes late, which moves the next cue over midnight. */
const nightRun = [
  item(THURSDAY, '23:10', 'Last orders', 45, {
    startedAt: onDay(THURSDAY, '23:30'),
    endedAt: null,
  }),
  item(THURSDAY, '23:55', 'Sparkler send-off', 20, { startedAt: null, endedAt: null }),
];

export const LONG_CUE =
  'Welcome drinks on the terrace with the string quartet, canapés from the Lagos kitchen and the first photographs';

/** As long as a title may be. */
export const LONGEST_CUE =
  'Welcome drinks on the terrace with the string quartet, canapés from the Lagos kitchen and the first photographs together';

const PICKS_AND_REPLIES = [day('picksClose', '2026-10-24'), day('repliesClose', '2026-10-26')];

const weddingPlanned = wedding({
  guests: { coming: 96, replied: 0.85 },
  deadlines: [...PICKS_AND_REPLIES, day('finalNumbers', '2026-11-02')],
});
const birthdayPlanned = birthday({
  guests: { coming: 31, replied: 0.63 },
  deadlines: [day('finalNumbers', '2026-10-22'), day('shareTables', '2026-10-24')],
});
const partyUnsent = party({ deadlines: [day('finalNumbers', '2026-11-21')] });

export const PLANNING = [birthdayPlanned, weddingPlanned, partyUnsent, engagement()];

export const MANY_DUE = [
  birthdayPlanned,
  wedding({
    guests: { coming: 96, replied: 0.85 },
    deadlines: [
      ...PICKS_AND_REPLIES,
      day('shareTables', '2026-10-23'),
      day('finalNumbers', '2026-10-25'),
    ],
  }),
  party(),
  engagement(),
];

export const ONE_LATER = [
  birthday({ guests: { coming: 31, replied: 0.63 } }),
  wedding({ guests: { coming: 96, replied: 0.85 }, deadlines: PICKS_AND_REPLIES }),
  partyUnsent,
  engagement(),
];

export const QUIET = [wedding({ guests: { coming: 96, replied: 0.85 } }), engagement()];

const partyInvited = (coming: number, replied: number, picks: string | null = null) =>
  party({
    guests: { coming, replied },
    deadlines: [...(picks == null ? [] : [day('picksClose', picks)]), ...PARTY_NEEDS],
  });

const WEDDING_DAY = [openEvening(), partyInvited(64, 0.52, '2026-11-10'), engagement()];

export const weddingDay = (arrived: number, run?: readonly RunItem[]): HomeEvent[] => [
  wedding({
    guests: { coming: 118, replied: 0.94, arrived },
    deadlines: [day('shareTables', '2026-11-04')],
    ...(run != null && { run }),
  }),
  ...WEDDING_DAY,
];

const OTHER_LIVE = {
  startsAt: '2026-11-05T18:00:00Z',
  endsAt: '2026-11-05T21:00:00Z',
  guests: { coming: 0, replied: 0, arrived: 37 },
};

const besideTheWedding = (...others: HomeEvent[]) => [
  ...weddingDay(41, eveningRun([['18:00']])).slice(0, 1),
  ...others,
  ...WEDDING_DAY.slice(1),
];

export const TWO_LIVE = besideTheWedding(openEvening(OTHER_LIVE));

export const TWO_LIVE_LONG = besideTheWedding(
  openEvening({ ...OTHER_LIVE, name: 'Ire Events open evening at the Garden Pavilion, Ikoyi' }),
);

export const THREE_LIVE = besideTheWedding(bookLaunch(), openEvening(OTHER_LIVE));

/** Names, a title and counts as long as they come: what the page has to fit. */
export const CROWDED = [
  wedding({
    name: 'Adaeze Okonkwo-Bright & Tunde Bankole-Harrington’s wedding weekend',
    guests: { coming: 1118, replied: 0.94, arrived: 1041 },
    run: eveningRun([['18:00']], { '18:00': LONGEST_CUE }),
  }),
  openEvening(),
  party({
    name: 'Ire Events end-of-year party for clients, partners and their families',
    guests: { coming: 1264, replied: 0.52 },
    deadlines: [day('picksClose', '2026-11-10'), ...PARTY_NEEDS],
  }),
  engagement(),
];

export const WEDDING_FRIDAY = weddingDay(112, fridayRun);

export const WEDDING_NIGHT = weddingDay(118, nightRun);

export const LAST_DAY_DUE = [
  ...weddingDay(118).slice(0, 1),
  openEvening(),
  partyInvited(64, 0.52, '2026-11-07'),
  engagement(),
];

/** The wedding is over, and an afternoon of the studio's is still on. */
export const LAST_DAY_LIVE = [
  ...weddingDay(118).slice(0, 1),
  openEvening({
    startsAt: '2026-11-07T13:00:00Z',
    endsAt: '2026-11-07T18:00:00Z',
    guests: { coming: 0, replied: 0, arrived: 37 },
  }),
  partyInvited(64, 0.52, '2026-11-10'),
  engagement(),
];

export const OPEN_EVENING = [
  openEvening({ guests: { coming: 0, replied: 0, arrived: 37 } }),
  partyInvited(71, 0.58),
  engagement(),
];
