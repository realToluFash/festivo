import { type Shown, shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import {
  type DayFacts,
  type Destination,
  type Figure,
  type NeedRow,
  type Pill,
  type Section,
  type Stage,
  type StageState,
  type Task,
  coverPills,
  dayNeeds,
  planningNeeds,
  stageOf,
  timeWords,
  todayOf,
} from './overviewStagesRules.ts';

export type { Pill, PillMark } from './overviewStagesRules.ts';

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
  /** The reader is a Member who can view, so what the role cannot do is not offered. */
  canView: boolean;
  name: string;
  draft: boolean;
  startsAt: string;
  endsAt: string;
  /** The event's own time zone: its days and times are written in it whatever the device's. */
  zone: string;
  now: string;
  today: string;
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
  /** Whether the day's figures are fresh, so the cover says when they were read. */
  fresh: boolean;
  service: boolean;
  coming: readonly ComingRow[];
  hosts: string;
  replies: Replies | null;
  peopleStrong: string | null;
  peopleLine: string;
  /** The cards of a board whose page stops short of the stage's own; null when it runs to the doors. */
  drawn: readonly Section[] | null;
}

type Told = Omit<StageSample, 'stage' | 'today' | 'pills' | 'asOf'>;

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

function wedding(now: string, draft = false) {
  return {
    wedding: true,
    canView: false,
    name: WEDDING_NAME,
    draft,
    startsAt: STARTS,
    endsAt: ENDS,
    zone: 'Europe/London',
    now,
    when: 'Thu 5 to Sat 7 Nov · 18:00',
    venue: 'The Ashcombe Rooms, London',
    fresh: false,
    offlineAsOf: null,
    setUp: null,
    run: null,
    service: false,
    hosts: HOSTS,
    replies: null,
    peopleStrong: null,
    drawn: null,
  };
}

const STARTS_ROW: ComingRow = {
  title: `${WEDDING_NAME} starts`,
  day: '2026-11-05',
  kind: 'event',
};
const ENDS_ROW: ComingRow = { title: `${WEDDING_NAME} ends`, day: '2026-11-07', kind: 'event' };

const SETUP: Told = {
  ...wedding('2026-09-12T08:41:00Z', true),
  venue: 'Venue to be confirmed',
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

const PLANNING: Told = {
  ...wedding('2026-10-24T08:41:00Z'),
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

const CAN_VIEW: Told = {
  ...PLANNING,
  canView: true,
  figures: [
    COMING_FIGURE,
    NO_REPLY_FIGURE,
    { key: 'withSeat', label: 'With a seat', value: '56', line: 'of 96 coming', to: 'seating' },
  ],
  needs: [],
};

const NGOZI = { id: 'ngozi', name: 'Ngozi Eze', late: 72 };
const TARIQ = { id: 'tariq', name: 'Tariq Hassan', late: 132 };
const NAMESAKE = { id: 'ngozi-waiter', name: NGOZI.name, late: 12 };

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

const DAY: Told = {
  ...wedding('2026-11-05T18:12:00Z'),
  fresh: true,
  figures: dayFigures({ arrived: 41, coming: 118, staff: [5, 8], seated: 116 }),
  needs: dayNeeds(DAY_FACTS),
  run: {
    now: 'Welcome drinks',
    ends: '2026-11-05T19:00:00Z',
    next: 'Grand entrance',
    nextAt: '2026-11-05T19:30:00Z',
  },
  service: true,
  coming: [ENDS_ROW],
  peopleStrong: '118 coming',
  peopleLine: 'of 156 invited',
};

const COVERED: Told = { ...DAY, needs: dayNeeds({ ...DAY_FACTS, nobodyOn: [] }) };

const BEFORE_MIDNIGHT: Told = {
  ...COVERED,
  now: '2026-11-05T23:55:00Z',
  run: {
    now: 'Last dance',
    ends: '2026-11-06T00:10:00Z',
    next: 'Carriages',
    nextAt: '2026-11-06T00:10:00Z',
  },
};

const SAME_NAME: Told = {
  ...DAY,
  needs: dayNeeds({ ...DAY_FACTS, notHere: [NGOZI, NAMESAKE, TARIQ] }),
};

const CALM: Told = {
  ...DAY,
  figures: dayFigures({ arrived: 41, coming: 118, staff: [7, 8], seated: 118 }),
  needs: [],
};

const GALA_LATE = [72, 58, 45, 40, 31, 24, 16, 12, 0];

const LARGE: Told = {
  ...DAY,
  wedding: false,
  name: 'Winter charity gala',
  startsAt: '2026-11-05T18:00:00Z',
  endsAt: '2026-11-05T23:00:00Z',
  when: 'Thu 5 Nov · 18:00',
  venue: 'Guildhall, London',
  figures: dayFigures({ arrived: 212, coming: 431, staff: [83, 100], seated: 413 }),
  needs: dayNeeds({
    nobodyOn: ['Cocktail bar', 'Cloakroom'].map((station, index) => ({
      station,
      due: { id: `gala-${index + 1}`, name: `Person ${index + 1}`, late: GALA_LATE[index] ?? 0 },
    })),
    notHere: GALA_LATE.map((late, index) => ({
      id: `gala-${index + 1}`,
      name: `Person ${index + 1}`,
      late,
    })),
    unseated: 18,
    coming: 431,
    didntClockIn: 3,
  }),
  run: {
    now: 'Drinks reception',
    ends: '2026-11-05T18:30:00Z',
    next: 'Dinner',
    nextAt: '2026-11-05T18:30:00Z',
  },
  coming: [{ title: 'Winter charity gala ends', day: '2026-11-05', kind: 'event' }],
  peopleStrong: '431 coming',
  peopleLine: 'of 500 invited',
};

const SMALL: Told = {
  ...DAY,
  wedding: false,
  name: 'Chidi’s 40th birthday dinner',
  startsAt: '2026-11-14T19:00:00Z',
  endsAt: '2026-11-14T23:00:00Z',
  now: '2026-11-14T19:20:00Z',
  when: 'Sat 14 Nov · 19:00',
  venue: 'Home',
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

const FINISHED: Told = {
  ...wedding('2026-11-09T09:41:00Z'),
  figures: [
    ...dayFigures({ arrived: 112, coming: 118 }),
    { key: 'coming', label: 'Coming', value: '118', line: 'of 156 invited', to: 'coming' },
  ],
  needs: [],
  coming: [],
  peopleStrong: '118 coming',
  peopleLine: 'of 156 invited',
};

const LONG_NAME: Told = {
  ...COVERED,
  wedding: false,
  name: 'The Okonkwo-Adeyemi and Bakare families’ golden wedding anniversary weekend',
  startsAt: STARTS,
  endsAt: ENDS,
  drawn: ['needs', 'run'],
};

function staged(told: Told): StageSample {
  return {
    ...told,
    stage: stageOf(told, told.now),
    today: todayOf(told.now, told.zone),
    pills: coverPills(told, told.now),
    asOf: told.fresh ? timeWords(told.now, told.zone) : null,
  };
}

export const SAMPLES: Record<StageState, StageSample> = {
  setup: staged(SETUP),
  planning: staged(PLANNING),
  day: staged(DAY),
  dayOffline: staged({ ...DAY, fresh: false, offlineAsOf: '18:07' }),
  dayCovered: staged(COVERED),
  daySameName: staged(SAME_NAME),
  dayBeforeMidnight: staged(BEFORE_MIDNIGHT),
  dayAtMidnight: staged({ ...BEFORE_MIDNIGHT, now: '2026-11-06T00:00:00Z' }),
  dayLarge: staged(LARGE),
  dayCalm: staged(CALM),
  small: staged(SMALL),
  finished: staged(FINISHED),
  canView: staged(CAN_VIEW),
  longName: staged(LONG_NAME),
  loading: staged(PLANNING),
  failed: staged(PLANNING),
  partFailed: staged({ ...DAY, needs: 'failed', drawn: ['needs', 'run', 'service'] }),
};

/** The sample as the app's own event card reads it, from the same start and end its stage comes from. */
export function shownSample(sample: StageSample): Shown {
  const wedding = sampleEvent('evt-wed-4');
  if (wedding == null) throw new Error('The sample wedding has gone from the demo’s events.');

  return shownEvent(
    {
      ...wedding,
      name: sample.name,
      startsAt: sample.startsAt,
      endsAt: sample.endsAt,
      status: sample.draft ? 'draft' : 'live',
    },
    new Date(sample.now),
  );
}
