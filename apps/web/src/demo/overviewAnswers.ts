import { type Allowance, ALLOWANCE } from './assistantDraft.ts';
import { AREA_NAMES } from './assistantPanel.ts';
import { whole } from './budget.ts';
import { type Area, EVENT_WORDS } from './events.ts';

/** sc-3992: Overview's two questions in sc-3982's panel. The board's English; `[en]` owns the words and the developer keys them for es, fr and pt. */
export const OA = {
  summarise: 'Summarise where we stand',
  late: 'What’s late?',
  reminder: 'Draft a reminder to those who haven’t replied',
  needsAsked: 'What can’t my guests eat?',
  notShown: 'not shown with your access',
  in: ', in ',
  allDates: 'All dates',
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
  otherQuestion:
    'Other questions answer as in sc-3982’s panel. Try “What can’t my guests eat?”, “What’s late?” or “Where do we stand?”.',
  reminderChip: 'Drafting a reminder is sc-3994’s chip; its demo shows the draft.',
} as const;

const LOCALE = 'en-US';

export type Resource = 'event' | 'guests' | 'seating' | 'dates' | 'messages' | 'budget';
export type Subject = keyof typeof OA.subjects;

export type Need = 'tree_nuts' | 'peanuts' | 'gluten' | 'milk' | 'vegetarian' | 'vegan' | 'halal';

const NEED_WORDS: Record<Need, (n: number) => string> = {
  tree_nuts: (n) => (n === 1 ? 'nut allergy' : 'nut allergies'),
  peanuts: (n) => (n === 1 ? 'peanut allergy' : 'peanut allergies'),
  gluten: () => 'coeliac',
  milk: (n) => (n === 1 ? 'milk allergy' : 'milk allergies'),
  vegetarian: () => 'vegetarian',
  vegan: () => 'vegan',
  halal: () => 'halal',
};

export type DateArea = Area | 'vendors' | 'events';

export interface Milestone {
  at: string;
  title: string;
  area: DateArea;
  standing: 'passed' | 'overdue' | 'upcoming';
  nextUp: boolean;
}

/** One event's six resources as the API gives them to the model: counts and totals, never a row, a name, a note, a message's text or a budget line. */
export interface Fixture {
  event: { name: string; status: 'live' | 'paused'; timeZone: string; currency: string };
  guests: {
    people: number;
    coming: number;
    notComing: number;
    notSure: number;
    noReply: number;
    /** Companions waiting on their guest's answer: never counted as No reply. */
    held: number;
    needs: readonly { code: Need; count: number }[] | null;
  };
  seating: {
    reason: 'noPlan' | null;
    seats: number;
    free: number;
    coming: number;
    seated: number;
    withoutSeat: number;
  };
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

/** The wedding's sample: Overview's Guests card (142 invited: 96 coming, 9, 10, 21 and 6 held), its timeline with two Overdue dates added, the Budget's totals. Sample, never spec. */
export const WEDDING_FIXTURE: Fixture = {
  event: {
    name: 'Adaeze & Tunde’s wedding',
    status: 'live',
    timeZone: 'Europe/London',
    currency: 'GBP',
  },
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
  seating: { reason: null, seats: 80, free: 12, coming: 96, seated: 68, withoutSeat: 28 },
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

export const NOTHING_YET: Fixture = {
  ...WEDDING_FIXTURE,
  seating: { reason: 'noPlan', seats: 0, free: 0, coming: 96, seated: 0, withoutSeat: 96 },
  budget: { low: 0, high: 0, perHead: null, ceiling: null },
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

export type Target = Area | 'dates';

export type Bit = { kind: 'text'; text: string } | { kind: 'link'; to: Target; text: string };

export type Block =
  | { kind: 'status'; bits: readonly Bit[] }
  | { kind: 'para'; bits: readonly Bit[] }
  | { kind: 'list'; items: readonly (readonly Bit[])[] };

export interface Answer {
  question: string;
  blocks: readonly Block[];
  lookedAt: readonly string[];
}

const text = (words: string): Bit => ({ kind: 'text', text: words });
const AREA_WORDS: Record<Target, string> = { ...AREA_NAMES, dates: OA.allDates };
const link = (to: Target): Bit => ({ kind: 'link', to, text: AREA_WORDS[to] });

const inArea = (words: string, to: Target): Bit[] => [text(words + OA.in), link(to), text('.')];

const count = (n: number) => n.toLocaleString(LOCALE);

/** A milestone's day and time in the event's zone: "Tuesday, Nov 3, 23:59" (24-hour, the house's date style). */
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

/** The sidebar's area for a milestone, or All dates when its area has no page in the event (AC, What's late?). */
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

const notShown = (subject: Subject): Bit[] => [text(`${OA.subjects[subject]}: ${OA.notShown}`)];

function line(subject: Subject, bits: readonly Bit[]): Bit[] {
  return [text(`${OA.subjects[subject]}: `), ...bits];
}

function overdueOf(fixture: Fixture): Milestone[] {
  return fixture.dates
    .filter((one) => one.standing === 'overdue')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function nextUpOf(fixture: Fixture): Milestone | null {
  return fixture.dates.find((one) => one.nextUp) ?? null;
}

function datesLine(fixture: Fixture): Bit[] {
  const zone = fixture.event.timeZone;
  const late = overdueOf(fixture);
  const next = nextUpOf(fixture);
  if (fixture.dates.length === 0) return line('dates', inArea('no dates yet', 'dates'));
  if (late.length > 0)
    return line(
      'dates',
      inArea(`${count(late.length)} overdue, ${listWords(late.map((one) => one.title))}`, 'dates'),
    );
  const words =
    next == null ? 'nothing overdue' : `Next up: ${next.title}, ${whenWords(next.at, zone)}`;

  return line('dates', inArea(words, 'dates'));
}

function messagesLine(fixture: Fixture): Bit[] {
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

function budgetLine(fixture: Fixture): Bit[] {
  const b = fixture.budget;
  if (b == null) return notShown('budget');
  const money = (minor: number) => whole(minor, fixture.event.currency);
  if (b.high === 0) return line('budget', inArea('no costs yet', 'budget'));
  const range = b.low === b.high ? money(b.low) : `${money(b.low)} to ${money(b.high)}`;
  const ceiling = b.ceiling == null ? '' : ` against a ${money(b.ceiling)} ceiling`;
  const head = b.perHead == null ? '' : `, ${money(b.perHead)} a head`;

  return line('budget', inArea(range + ceiling + head, 'budget'));
}

function seatingLine(fixture: Fixture): Bit[] {
  const s = fixture.seating;
  if (s.reason === 'noPlan') return line('seating', inArea('no plan yet', 'seating'));

  return line(
    'seating',
    inArea(
      `${count(s.seated)} of ${count(s.coming)} coming have a seat, ${count(s.withoutSeat)} don’t, and ${count(s.free)} seats are free`,
      'seating',
    ),
  );
}

/** What the person may read of the fixture: a resource they may not read is not given, so nothing from inside it can be said (AC). */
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
    event: OA.lookedAt.event,
    guests: access.guests
      ? OA.lookedAt.guests(count(fixture.guests.people), fixture.guests.people === 1)
      : null,
    seating: access.seating ? OA.lookedAt.seating : null,
    dates: OA.lookedAt.dates(count(fixture.dates.length), fixture.dates.length),
    messages: access.messages ? OA.lookedAt.messages : null,
    budget: access.budget ? OA.lookedAt.budget : null,
  };

  return read.map((one) => all[one]).filter((one): one is string => one != null);
}

export function summaryOf(all: Fixture, access: Access): Answer {
  const fixture = given(all, access);
  const g = fixture.guests;
  const items: Bit[][] = [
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
  const status: Block[] =
    fixture.event.status === 'paused'
      ? [{ kind: 'status', bits: [text(EVENT_WORDS.nextResume)] }]
      : [];

  return {
    question: OA.summarise,
    blocks: [...status, { kind: 'list', items }],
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

export function lateOf(fixture: Fixture, access: Access): Answer {
  const zone = fixture.event.timeZone;
  const late = overdueOf(fixture);
  const next = nextUpOf(fixture);
  const read = lookedAtOf(fixture, access, ['event', 'dates']);

  if (late.length === 0)
    return {
      question: OA.late,
      blocks: [
        {
          kind: 'para',
          bits:
            next == null
              ? [text('Nothing is late, and nothing is next up.')]
              : [
                  text(`Nothing is late. Next up: ${next.title}, ${whenWords(next.at, zone)}`),
                  text(OA.in),
                  link(dateTarget(next.area)),
                  text('.'),
                ],
        },
      ],
      lookedAt: read,
    };

  return {
    question: OA.late,
    blocks: [
      {
        kind: 'para',
        bits: [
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
    lookedAt: read,
  };
}

export function needsOf(fixture: Fixture, access: Access): Answer {
  const needs = given(fixture, access).guests.needs;

  return {
    question: OA.needsAsked,
    blocks: [
      {
        kind: 'para',
        bits:
          access.guestsManage && needs != null
            ? [
                text(`By their answers: ${needsWords(needs)}. Each guest’s needs are`),
                text(' in '),
                link('guests'),
                text('.'),
              ]
            : [text(`Their needs are ${OA.notShown}.`)],
      },
    ],
    lookedAt: lookedAtOf(fixture, access, ['event', 'guests']),
  };
}

export type Ask = 'summarise' | 'late' | 'needs';

export function askOf(words: string): Ask | null {
  if (/\b(eat|diet|allerg|needs?)\b/iu.test(words)) return 'needs';
  if (/\b(late|overdue)\b/iu.test(words)) return 'late';
  if (/\b(stand|summar\w*|where)\b/iu.test(words)) return 'summarise';

  return null;
}

export function answerOf(ask: Ask, fixture: Fixture, access: Access): Answer {
  if (ask === 'late') return lateOf(fixture, access);
  if (ask === 'needs') return needsOf(fixture, access);

  return summaryOf(fixture, access);
}

export function linksIn(answer: Answer): Target[] {
  const bits = answer.blocks.flatMap((block) =>
    block.kind === 'list' ? block.items.flat() : block.bits,
  );

  return bits.flatMap((bit) => (bit.kind === 'link' ? [bit.to] : []));
}

export function wordsOf(answer: Answer): string {
  const one = (bits: readonly Bit[]) => bits.map((bit) => bit.text).join('');

  return answer.blocks
    .flatMap((block) => (block.kind === 'list' ? block.items.map(one) : [one(block.bits)]))
    .join('\n');
}

export const OVERVIEW_STATES = [
  'overviewEmpty',
  'overviewEmptyDraft',
  'overviewSummary',
  'overviewNoBudget',
  'overviewPaused',
  'overviewNothingYet',
  'overviewLate',
  'overviewNothingLate',
  'overviewNeeds',
  'overviewQuestionsOnly',
] as const;
export type OverviewState = (typeof OVERVIEW_STATES)[number];

export function overviewStateOf(value: string | null): OverviewState | null {
  return OVERVIEW_STATES.find((one) => one === value) ?? null;
}

export interface OverviewStart {
  fixture: Fixture;
  access: Access;
  /** A Member with no messages.manage: sc-3982's Explains only line, and never sc-3994's chip. */
  explainsOnly: boolean;
  draftChip: Allowance | null;
  questionsOnly: null | { canBuy: boolean };
  asked: Ask | null;
}

const BASE: OverviewStart = {
  fixture: WEDDING_FIXTURE,
  access: OWNER_ACCESS,
  explainsOnly: false,
  draftChip: null,
  questionsOnly: null,
  asked: null,
};

export function overviewStart(state: OverviewState): OverviewStart {
  switch (state) {
    case 'overviewEmpty':
      return { ...BASE, explainsOnly: true };
    case 'overviewEmptyDraft':
      return { ...BASE, draftChip: ALLOWANCE.included };
    case 'overviewSummary':
      return { ...BASE, asked: 'summarise' };
    case 'overviewNoBudget':
      return { ...BASE, access: NO_BUDGET_ACCESS, explainsOnly: true, asked: 'summarise' };
    case 'overviewPaused':
      return {
        ...BASE,
        fixture: { ...WEDDING_FIXTURE, event: { ...WEDDING_FIXTURE.event, status: 'paused' } },
        asked: 'summarise',
      };
    case 'overviewNothingYet':
      return { ...BASE, fixture: NOTHING_YET, asked: 'summarise' };
    case 'overviewLate':
      return { ...BASE, asked: 'late' };
    case 'overviewNothingLate':
      return { ...BASE, fixture: NOTHING_LATE, asked: 'late' };
    case 'overviewNeeds':
      return { ...BASE, asked: 'needs' };
    case 'overviewQuestionsOnly':
      return { ...BASE, questionsOnly: { canBuy: true } };
  }
}

export const OVERVIEW_STATE_NAMES: Record<OverviewState, string> = {
  overviewEmpty:
    'Empty, a Member without messages.manage: Summarise where we stand and What’s late?, no cost line',
  overviewEmptyDraft: 'Empty, an Owner before the first day: sc-3994’s drafting chip third',
  overviewSummary: 'Summarise where we stand: six lines, each linked, six in Looked at',
  overviewNoBudget: 'The same without budget.read: “Budget: not shown with your access”, five',
  overviewPaused: 'A paused event: Overview’s Paused line first, with no link',
  overviewNothingYet: 'Nothing yet: “Seating: no plan yet”, “Budget: no costs yet”, still linked',
  overviewLate: 'What’s late?: two Overdue, to Seating and to All dates',
  overviewNothingLate: 'What’s late? with nothing overdue: Next up, linked',
  overviewNeeds: '“What can’t my guests eat?”, typed: counts per need code, never a name',
  overviewQuestionsOnly:
    'Questions only, an Owner: Add credits, both chips still shown, no drafting chip',
};

export function overviewAt(state: OverviewState): string {
  return `/demo/events/evt-wed-4?assistant=${state}`;
}

export const OVERVIEW_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'Overview with the panel (sc-3992) · 1280 × 800',
    states: OVERVIEW_STATES.map((state) => ({
      to: overviewAt(state),
      name: OVERVIEW_STATE_NAMES[state],
    })),
  },
];
