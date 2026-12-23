import { whole } from '../budget/BudgetModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS, W as EW } from '../events/EventsWords.ts';
import {
  ALL_DATES,
  type Part,
  type Start,
  type Turn,
  messagesIn,
  startOf,
} from './assistantModel.ts';
import { DM, type DraftStart, draftStartOf } from './draftMessageModel.ts';

/** sc-147479: sc-3992's two questions on the app's Overview. The words and shapes are sc-3992's (the web's overviewAnswers.ts); only where each line's action goes is the app's. */
export const OV = {
  notShown: 'not shown with your access',
  in: ', in ',
  subjects: {
    replies: 'Replies',
    seating: 'Seating',
    needs: 'Needs',
    dates: 'Dates',
    messages: 'Messages',
    budget: 'Budget',
  },
  lookedAt: {
    event: 'the event’s details',
    guests: (count: string, one: boolean) => `counts only: ${count} ${one ? 'guest' : 'guests'}`,
    seating: 'the room in numbers',
    dates: (count: string, n: number) =>
      n === 0 ? 'no dates' : n === 1 ? '1 date' : `${count} dates`,
    messages: 'message counts',
    budget: 'the budget’s totals',
  },
} as const;

const LOCALE = 'en-US';

export type Resource = 'event' | 'guests' | 'seating' | 'dates' | 'messages' | 'budget';
export type Subject = keyof typeof OV.subjects;
export type Need = 'tree_nuts' | 'gluten' | 'vegetarian';

const NEED_WORDS: Record<Need, (n: number) => string> = {
  tree_nuts: (n) => (n === 1 ? 'nut allergy' : 'nut allergies'),
  gluten: () => 'coeliac',
  vegetarian: () => 'vegetarian',
};

/** A milestone's area as the web names it: run of show's is Schedule here, and vendors' and the event's own have no page in the event, so they go to All dates. */
export type DateArea = 'seating' | 'schedule' | 'vendors' | 'events';

export interface Milestone {
  at: string;
  title: string;
  area: DateArea;
  standing: 'passed' | 'overdue' | 'upcoming';
  nextUp: boolean;
}

export interface Fixture {
  event: { status: 'live' | 'paused'; timeZone: string };
  guests: {
    people: number;
    coming: number;
    notComing: number;
    notSure: number;
    noReply: number;
    held: number;
    needs: readonly { code: Need; count: number }[] | null;
  };
  seating: { seats: number; free: number; coming: number; seated: number; withoutSeat: number };
  dates: readonly Milestone[];
  messages: {
    scheduled: number;
    nextAt: string | null;
    bounced: number;
    notSent: number;
    held: number;
  };
  budget: { low: number; high: number; perHead: number | null; ceiling: number | null } | null;
}

/** sc-3992's wedding sample, number for number, so the app's answers read as the web's. Sample, never spec. */
export const WEDDING_FIXTURE: Fixture = {
  event: { status: 'live', timeZone: 'Europe/London' },
  guests: {
    people: 142,
    coming: 96,
    notComing: 9,
    notSure: 10,
    noReply: 21,
    held: 6,
    needs: [
      { code: 'tree_nuts', count: 4 },
      { code: 'gluten', count: 2 },
      { code: 'vegetarian', count: 9 },
    ],
  },
  seating: { seats: 80, free: 12, coming: 96, seated: 68, withoutSeat: 28 },
  dates: [
    {
      at: '2026-11-02T23:59:00Z',
      title: 'Agree the toasts',
      area: 'seating',
      standing: 'overdue',
      nextUp: true,
    },
    {
      at: '2026-11-03T09:00:00Z',
      title: 'Confirm the cake',
      area: 'vendors',
      standing: 'overdue',
      nextUp: false,
    },
    {
      at: '2026-11-05T18:00:00Z',
      title: 'Adaeze & Tunde’s wedding starts',
      area: 'events',
      standing: 'upcoming',
      nextUp: false,
    },
    {
      at: '2026-11-07T15:00:00Z',
      title: 'Adaeze & Tunde’s wedding ends',
      area: 'events',
      standing: 'upcoming',
      nextUp: false,
    },
  ],
  messages: { scheduled: 2, nextAt: '2026-11-04T10:00:00Z', bounced: 3, notSent: 1, held: 5 },
  budget: { low: 1973000, high: 2306000, perHead: 20552, ceiling: 2200000 },
};

export const NOTHING_LATE: Fixture = {
  ...WEDDING_FIXTURE,
  dates: WEDDING_FIXTURE.dates
    .filter((one) => one.standing !== 'overdue')
    .map((one, at) => ({ ...one, nextUp: at === 0 })),
};

export const PAUSED: Fixture = {
  ...WEDDING_FIXTURE,
  event: { ...WEDDING_FIXTURE.event, status: 'paused' },
};

export interface Access {
  guests: boolean;
  guestsManage: boolean;
  seating: boolean;
  messages: boolean;
  budget: boolean;
}

export const OWNER_ACCESS: Access = {
  guests: true,
  guestsManage: true,
  seating: true,
  messages: true,
  budget: true,
};

export const NO_BUDGET_ACCESS: Access = { ...OWNER_ACCESS, budget: false };

export const GUESTS_ONLY_ACCESS: Access = {
  guests: true,
  guestsManage: false,
  seating: false,
  messages: false,
  budget: false,
};

export interface Overview {
  fixture: Fixture;
  access: Access;
}

type Target = Extract<AreaKey, 'guests' | 'seating' | 'messages' | 'budget' | 'schedule'> | 'dates';

const text = (words: string): Part => ({ kind: 'text', text: words });
const link = (to: Target): Part =>
  to === 'dates'
    ? { kind: 'dates', text: ALL_DATES }
    : { kind: 'area', area: to, text: AREA_WORDS[to] };

const inArea = (words: string, to: Target): Part[] => [text(words + OV.in), link(to), text('.')];
const count = (n: number) => n.toLocaleString(LOCALE);

export function whenWords(at: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat(LOCALE, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(at));
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));

  return `${day}, ${time}`;
}

/** A milestone's area as the navigation names it, or All dates when its area has no page in the event (sc-147479, What's late?). */
export function dateTarget(area: DateArea): Target {
  return area === 'vendors' || area === 'events' ? 'dates' : area;
}

function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function needsWords(needs: Fixture['guests']['needs']): string {
  if (needs == null || needs.length === 0) return 'none on any answer';
  return needs.map((one) => `${count(one.count)} ${NEED_WORDS[one.code](one.count)}`).join(', ');
}

const notShown = (subject: Subject): Part[] => [text(`${OV.subjects[subject]}: ${OV.notShown}`)];
const line = (subject: Subject, parts: readonly Part[]): Part[] => [
  text(`${OV.subjects[subject]}: `),
  ...parts,
];

function overdueOf(fixture: Fixture): Milestone[] {
  return fixture.dates
    .filter((one) => one.standing === 'overdue')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function nextUpOf(fixture: Fixture): Milestone | null {
  return fixture.dates.find((one) => one.nextUp) ?? null;
}

function datesLine(fixture: Fixture): Part[] {
  const late = overdueOf(fixture);
  const next = nextUpOf(fixture);
  if (fixture.dates.length === 0) return line('dates', inArea('no dates yet', 'dates'));
  if (late.length > 0)
    return line(
      'dates',
      inArea(`${count(late.length)} overdue, ${listWords(late.map((one) => one.title))}`, 'dates'),
    );
  const words =
    next == null
      ? 'nothing overdue'
      : `Next up: ${next.title}, ${whenWords(next.at, fixture.event.timeZone)}`;

  return line('dates', inArea(words, 'dates'));
}

function messagesLine(fixture: Fixture): Part[] {
  const m = fixture.messages;
  const next =
    m.nextAt == null ? '' : `, the next on ${whenWords(m.nextAt, fixture.event.timeZone)}`;
  const first = m.scheduled === 0 ? 'none scheduled' : `${count(m.scheduled)} scheduled${next}`;
  const trouble = [
    m.bounced > 0 ? `${count(m.bounced)} bounced` : null,
    m.notSent > 0 ? `${count(m.notSent)} not sent` : null,
    m.held > 0 ? `${count(m.held)} held: waiting for credits` : null,
  ].filter((one): one is string => one != null);

  return line(
    'messages',
    inArea(trouble.length === 0 ? first : `${first}. ${trouble.join(', ')}`, 'messages'),
  );
}

function budgetLine(fixture: Fixture): Part[] {
  const b = fixture.budget;
  if (b == null) return notShown('budget');
  if (b.high === 0) return line('budget', inArea('no costs yet', 'budget'));
  const range = b.low === b.high ? whole(b.low) : `${whole(b.low)} to ${whole(b.high)}`;
  const ceiling = b.ceiling == null ? '' : ` against a ${whole(b.ceiling)} ceiling`;
  const head = b.perHead == null ? '' : `, ${whole(b.perHead)} a head`;

  return line('budget', inArea(range + ceiling + head, 'budget'));
}

function seatingLine(fixture: Fixture): Part[] {
  const s = fixture.seating;

  return line(
    'seating',
    inArea(
      `${count(s.seated)} of ${count(s.coming)} coming have a seat, ${count(s.withoutSeat)} don’t, and ${count(s.free)} seats are free`,
      'seating',
    ),
  );
}

/** What the person may read: a resource they may not read is not given, so nothing from inside it can be said. */
export function given(fixture: Fixture, access: Access): Fixture {
  return {
    ...fixture,
    guests: { ...fixture.guests, needs: access.guestsManage ? fixture.guests.needs : null },
    budget: access.budget ? fixture.budget : null,
  };
}

export function lookedAtOf(
  fixture: Fixture,
  access: Access,
  read: readonly Resource[],
): readonly string[] {
  const all: Record<Resource, string | null> = {
    event: OV.lookedAt.event,
    guests: access.guests
      ? OV.lookedAt.guests(count(fixture.guests.people), fixture.guests.people === 1)
      : null,
    seating: access.seating ? OV.lookedAt.seating : null,
    dates: OV.lookedAt.dates(count(fixture.dates.length), fixture.dates.length),
    messages: access.messages ? OV.lookedAt.messages : null,
    budget: access.budget ? OV.lookedAt.budget : null,
  };

  return read.map((one) => all[one]).filter((one): one is string => one != null);
}

export function summaryOf({ fixture: all, access }: Overview): Turn {
  const fixture = given(all, access);
  const g = fixture.guests;
  const items: Part[][] = [
    access.guests
      ? line(
          'replies',
          inArea(
            `${count(g.coming)} coming, ${count(g.notComing)} not coming, ${count(g.notSure)} not sure yet, ${count(g.noReply)} no reply, ${count(g.held)} held`,
            'guests',
          ),
        )
      : notShown('replies'),
    access.seating ? seatingLine(fixture) : notShown('seating'),
    access.guestsManage ? line('needs', inArea(needsWords(g.needs), 'guests')) : notShown('needs'),
    datesLine(fixture),
    access.messages ? messagesLine(fixture) : notShown('messages'),
    budgetLine(fixture),
  ];

  return {
    question: DM.summarise,
    blocks: [
      ...(fixture.event.status === 'paused'
        ? [{ kind: 'para' as const, parts: [text(EW.pausedNotice)] }]
        : []),
      { kind: 'list', items },
    ],
    lookedAt: lookedAtOf(fixture, access, [
      'event',
      'guests',
      'seating',
      'dates',
      'messages',
      'budget',
    ]),
  };
}

export function lateOf({ fixture, access }: Overview): Turn {
  const zone = fixture.event.timeZone;
  const late = overdueOf(fixture);
  const next = nextUpOf(fixture);
  const lookedAt = lookedAtOf(fixture, access, ['event', 'dates']);

  if (late.length === 0)
    return {
      question: DM.late,
      blocks: [
        {
          kind: 'para',
          parts:
            next == null
              ? [text('Nothing is late, and nothing is next up.')]
              : [
                  text(`Nothing is late. Next up: ${next.title}, ${whenWords(next.at, zone)}`),
                  text(OV.in),
                  link(dateTarget(next.area)),
                  text('.'),
                ],
        },
      ],
      lookedAt,
    };

  return {
    question: DM.late,
    blocks: [
      {
        kind: 'para',
        parts: [
          text(
            late.length === 1 ? '1 date is overdue:' : `${count(late.length)} dates are overdue:`,
          ),
        ],
      },
      {
        kind: 'list',
        items: late.map((one) =>
          inArea(`${one.title}, due ${whenWords(one.at, zone)}`, dateTarget(one.area)),
        ),
      },
    ],
    lookedAt,
  };
}

/** A question asked on Overview, typed or one of its chips, as sc-3992's demo reads it. Asked in any other area, or not about where the event stands ("Where is Ngozi seated?"), it answers as sc-3983's assistant does. */
export function overviewTurnOf(
  question: string,
  overview: Overview | null,
  askedIn: AreaKey | null,
): Turn | null {
  if (overview == null || askedIn !== 'overview') return null;
  if (/\b(late|overdue)\b/iu.test(question)) return { ...lateOf(overview), question };
  if (/\b(stand|summar\w*)\b/iu.test(question)) return { ...summaryOf(overview), question };

  return null;
}

export const OVERVIEW_STATES = [
  'explainsOnly',
  'questionsOnly',
  'questionsOnlyAsk',
  'offline',
  'summary',
  'noBudget',
  'late',
  'nothingLate',
  'paused',
] as const;
export type OverviewState = (typeof OVERVIEW_STATES)[number];

export function overviewStateOf(value: string | undefined | null): OverviewState | null {
  return OVERVIEW_STATES.find((one) => one === value) ?? null;
}

export interface OverviewStart {
  overview: Overview;
  manage: boolean;
  draftingOn: boolean;
  questionsOnly: null | { canBuy: boolean };
  offline: boolean;
  asked: 'summarise' | 'late' | null;
}

const OWNER: OverviewStart = {
  overview: { fixture: WEDDING_FIXTURE, access: OWNER_ACCESS },
  manage: true,
  draftingOn: true,
  questionsOnly: null,
  offline: false,
  asked: null,
};

export function overviewStartOf(state: OverviewState): OverviewStart {
  switch (state) {
    case 'explainsOnly':
      return { ...OWNER, manage: false };
    case 'questionsOnly':
      return { ...OWNER, draftingOn: false, questionsOnly: { canBuy: true } };
    case 'questionsOnlyAsk':
      return { ...OWNER, draftingOn: false, questionsOnly: { canBuy: false } };
    case 'offline':
      return { ...OWNER, offline: true };
    case 'summary':
      return { ...OWNER, asked: 'summarise' };
    case 'noBudget':
      return {
        ...OWNER,
        overview: { fixture: WEDDING_FIXTURE, access: NO_BUDGET_ACCESS },
        asked: 'summarise',
      };
    case 'late':
      return { ...OWNER, asked: 'late' };
    case 'nothingLate':
      return { ...OWNER, overview: { fixture: NOTHING_LATE, access: OWNER_ACCESS }, asked: 'late' };
    case 'paused':
      return { ...OWNER, overview: { fixture: PAUSED, access: OWNER_ACCESS }, asked: 'summarise' };
  }
}

export const OWNER_OVERVIEW: Overview = OWNER.overview;

export function overviewStarts(state: OverviewState): { start: Start; draft: DraftStart } {
  const said = overviewStartOf(state);
  const turn =
    said.asked == null ? null : (said.asked === 'late' ? lateOf : summaryOf)(said.overview);
  const turns = turn == null ? [] : [turn];

  return {
    start: {
      ...startOf('empty'),
      area: 'overview',
      overview: said.overview,
      offline: said.offline,
      questionsOnly: said.questionsOnly == null ? null : { ...said.questionsOnly, asked: false },
      turns,
      messages: messagesIn(turns),
    },
    draft: { ...draftStartOf('overview'), manage: said.manage, draftingOn: said.draftingOn },
  };
}
