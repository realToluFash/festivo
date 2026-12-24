import {
  type DayFacts,
  type Destination,
  type Figure,
  type NeedRow,
  type Stage,
  type StageState,
  type Task,
  dayNeeds,
  planningNeeds,
  stageOf,
} from './overviewStagesRules.ts';

export type PillMark = 'draft' | 'live' | 'now' | 'finished';

export interface Pill {
  word: string;
  mark?: PillMark;
}

export interface ComingRow {
  title: string;
  day: string;
  kind: 'automatic' | 'event';
}

export interface SetUpRow {
  key: string;
  label: string;
  done: boolean;
  line?: string;
  value?: string;
  to: Destination;
}

export interface Replies {
  coming: number;
  maybe: number;
  noReply: number;
  held: number;
  notComing: number;
}

export interface StageSample {
  /** The boards' own wedding, which the demo's other flows are drawn with. */
  wedding: boolean;
  name: string;
  days: string;
  now: string;
  today: string;
  clock: string;
  stage: Stage;
  when: string;
  venue: string;
  pills: readonly Pill[];
  asOf: string | null;
  offlineAsOf: string | null;
  figures: readonly Figure[];
  setUp: { needed: readonly SetUpRow[]; canWait: readonly SetUpRow[] } | null;
  needs: readonly NeedRow[] | 'failed';
  run: { now: string; ends: string; next: string; nextAt: string } | null;
  service: boolean;
  coming: readonly ComingRow[];
  hosts: string;
  replies: Replies | null;
  peopleStrong: string | null;
  peopleLine: string;
}

const WEDDING_NAME = 'Adaeze & Tunde’s wedding';
const HOSTS = 'Adaeze Obi and Tunde Bakare';
const STARTS = '2026-11-05T18:00:00Z';
const ENDS = '2026-11-07T15:00:00Z';

const TASKS: readonly Task[] = [
  {
    key: 'finalNumbers',
    title: 'Give final numbers to the kitchen',
    short: 'final numbers',
    due: '2026-11-02',
    to: 'menu',
  },
  {
    key: 'tables',
    title: 'Share tables',
    short: 'tables',
    due: '2026-11-03',
    more: '40 without a seat',
    to: 'seating',
  },
];

function wedding(now: string, today: string, clock: string, draft = false) {
  return {
    wedding: true,
    name: WEDDING_NAME,
    days: '5 to 7 Nov',
    now,
    today,
    clock,
    stage: stageOf({ draft, startsAt: STARTS, endsAt: ENDS }, now),
    when: 'Thu 5 to Sat 7 Nov · 18:00',
    venue: 'The Ashcombe Rooms, London',
    asOf: null,
    offlineAsOf: null,
    setUp: null,
    run: null,
    service: false,
    hosts: HOSTS,
    replies: null,
    peopleStrong: null,
  };
}

const STARTS_ROW: ComingRow = {
  title: `${WEDDING_NAME} starts`,
  day: '2026-11-05',
  kind: 'event',
};
const ENDS_ROW: ComingRow = { title: `${WEDDING_NAME} ends`, day: '2026-11-07', kind: 'event' };

const SETUP: StageSample = {
  ...wedding('2026-09-12T08:41:00Z', '2026-09-12', '9:41', true),
  venue: 'Venue to be confirmed',
  pills: [{ word: 'Draft', mark: 'draft' }, { word: 'In 54 days' }],
  figures: [],
  setUp: {
    needed: [{ key: 'hosts', label: 'Hosts', done: true, line: HOSTS, to: 'hosts' }],
    canWait: [
      { key: 'guests', label: 'Guests', done: true, value: '156 on the list', to: 'guests' },
      { key: 'venue', label: 'Venue', done: false, value: 'Optional', to: 'venue' },
      { key: 'replyBy', label: 'Reply by', done: false, value: 'Optional', to: 'replyBy' },
    ],
  },
  needs: [],
  coming: [STARTS_ROW, ENDS_ROW],
  peopleLine: '156 on the list',
};

const COMING_FIGURE: Figure = {
  key: 'coming',
  label: 'Coming',
  value: '96',
  line: 'of 142 invited',
  to: 'coming',
};
const NO_REPLY_FIGURE: Figure = {
  key: 'noReply',
  label: 'No reply',
  value: '21',
  line: 'Reply by 4 Nov',
  to: 'noReply',
};

const PLANNING: StageSample = {
  ...wedding('2026-10-24T08:41:00Z', '2026-10-24', '9:41'),
  pills: [{ word: 'Live', mark: 'live' }, { word: 'In 12 days' }],
  figures: [
    COMING_FIGURE,
    NO_REPLY_FIGURE,
    {
      key: 'withoutSeat',
      label: 'Without a seat',
      value: '40',
      line: 'of 96 coming',
      to: 'seating',
    },
    {
      key: 'budget',
      label: 'Budget',
      value: '£18,400',
      suffix: 'settled',
      line: '£24,900 if all come',
      to: 'budget',
    },
  ],
  needs: planningNeeds({ waiting: 1, tasks: TASKS, replyBy: '2026-11-04' }),
  coming: [
    { title: 'Picks close', day: '2026-10-30', kind: 'automatic' },
    { title: 'Replies close', day: '2026-11-04', kind: 'automatic' },
    STARTS_ROW,
  ],
  replies: { coming: 96, maybe: 10, noReply: 21, held: 6, notComing: 9 },
  peopleLine: `Hosts · ${HOSTS}`,
};

const CAN_VIEW: StageSample = {
  ...PLANNING,
  figures: [
    COMING_FIGURE,
    NO_REPLY_FIGURE,
    { key: 'withSeat', label: 'With a seat', value: '56', line: 'of 96 coming', to: 'seating' },
  ],
  needs: [],
};

const NGOZI = { name: 'Ngozi Eze', late: 72 };
const TARIQ = { name: 'Tariq Hassan', late: 132 };

const DAY_FACTS: DayFacts = {
  nobodyOn: [{ station: 'Bar', due: NGOZI }],
  notHere: [NGOZI, TARIQ],
  unseated: 2,
  coming: 118,
  didntClockIn: 0,
};

function dayFigures(input: {
  arrived: number;
  coming: number;
  staff?: readonly [number, number];
  seated?: number;
}): Figure[] {
  const { arrived, coming, staff, seated } = input;

  return [
    {
      key: 'arrived',
      label: 'Arrived',
      value: String(arrived),
      line: `of ${coming}`,
      to: 'checkIn',
    },
    ...(staff == null
      ? []
      : [
          {
            key: 'staffHere',
            label: 'Staff here',
            value: String(staff[0]),
            line: `of ${staff[1]}`,
            to: 'whosHere' as const,
          },
        ]),
    ...(seated == null
      ? []
      : [
          {
            key: 'withSeat',
            label: 'With a seat',
            value: String(seated),
            line: `of ${coming} coming`,
            to: 'seating' as const,
          },
        ]),
  ];
}

const DAY: StageSample = {
  ...wedding('2026-11-05T18:12:00Z', '2026-11-05', '18:12'),
  pills: [{ word: 'Happening now', mark: 'now' }, { word: 'Day 1 of 3' }],
  asOf: '18:12',
  figures: dayFigures({ arrived: 41, coming: 118, staff: [5, 8], seated: 116 }),
  needs: dayNeeds(DAY_FACTS),
  run: { now: 'Welcome drinks', ends: '19:00', next: 'Grand entrance', nextAt: '19:30' },
  service: true,
  coming: [ENDS_ROW],
  peopleStrong: '118 coming',
  peopleLine: 'of 156 invited',
};

const COVERED: StageSample = { ...DAY, needs: dayNeeds({ ...DAY_FACTS, nobodyOn: [] }) };

const CALM: StageSample = {
  ...DAY,
  figures: dayFigures({ arrived: 41, coming: 118, staff: [7, 8], seated: 118 }),
  needs: [],
};

const GALA_LATE = [72, 58, 45, 40, 31, 24, 16, 12, 0];

const LARGE: StageSample = {
  ...DAY,
  wedding: false,
  name: 'Winter charity gala',
  days: '5 Nov',
  pills: [{ word: 'Happening now', mark: 'now' }],
  figures: dayFigures({ arrived: 212, coming: 431, staff: [83, 100], seated: 413 }),
  needs: dayNeeds({
    nobodyOn: ['Cocktail bar', 'Cloakroom'].map((station, index) => ({
      station,
      due: { name: `Person ${index + 1}`, late: GALA_LATE[index] ?? 0 },
    })),
    notHere: GALA_LATE.map((late, index) => ({ name: `Person ${index + 1}`, late })),
    unseated: 18,
    coming: 431,
    didntClockIn: 3,
  }),
  run: { now: 'Drinks reception', ends: '18:30', next: 'Dinner', nextAt: '18:30' },
  coming: [{ title: 'Winter charity gala ends', day: '2026-11-05', kind: 'event' }],
  peopleStrong: '431 coming',
  peopleLine: 'of 500 invited',
};

const SMALL: StageSample = {
  ...DAY,
  wedding: false,
  name: 'Chidi’s 40th birthday dinner',
  days: '14 Nov',
  now: '2026-11-14T19:20:00Z',
  today: '2026-11-14',
  clock: '19:20',
  pills: [{ word: 'Happening now', mark: 'now' }],
  asOf: '19:20',
  figures: [
    ...dayFigures({ arrived: 12, coming: 18 }),
    { key: 'coming', label: 'Coming', value: '18', line: 'of 20 invited', to: 'coming' },
  ],
  needs: [],
  run: null,
  service: false,
  coming: [{ title: 'Chidi’s 40th birthday dinner ends', day: '2026-11-14', kind: 'event' }],
  peopleStrong: '18 coming',
  peopleLine: 'of 20 invited',
};

const FINISHED: StageSample = {
  ...wedding('2026-11-09T09:41:00Z', '2026-11-09', '9:41'),
  pills: [{ word: 'Finished', mark: 'finished' }],
  figures: [
    ...dayFigures({ arrived: 112, coming: 118 }),
    { key: 'coming', label: 'Coming', value: '118', line: 'of 156 invited', to: 'coming' },
  ],
  needs: [],
  coming: [],
  peopleStrong: '118 coming',
  peopleLine: 'of 156 invited',
};

const LONG_NAME: StageSample = {
  ...COVERED,
  wedding: false,
  name: 'The Okonkwo-Adeyemi and Bakare families’ golden wedding anniversary weekend',
};

export const SAMPLES: Record<StageState, StageSample> = {
  setup: SETUP,
  planning: PLANNING,
  day: DAY,
  dayOffline: { ...DAY, asOf: null, offlineAsOf: '18:07' },
  dayCovered: COVERED,
  dayLarge: LARGE,
  dayCalm: CALM,
  small: SMALL,
  finished: FINISHED,
  canView: CAN_VIEW,
  longName: LONG_NAME,
  loading: PLANNING,
  failed: PLANNING,
  partFailed: { ...DAY, needs: 'failed' },
};
