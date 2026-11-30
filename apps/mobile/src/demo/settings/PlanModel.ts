/** sc-3948: Settings › Plan in the app, read only. The app shows the plan and never sells it. */

export const PLAN_STATES = [
  'free',
  'enterprise',
  'overdue',
  'pastDue',
  'readOnly',
  'over',
  'reader',
  'loading',
  'failed',
] as const;
export type PlanState = (typeof PLAN_STATES)[number];

export function planStateOf(name: string | undefined): PlanState {
  return PLAN_STATES.find((state) => state === name) ?? 'free';
}

export type Status = 'active' | 'past_due' | 'read_only';
export type Billed = 'card' | 'contract';
export type Load = 'loaded' | 'loading' | 'failed';

/** A limit of null is a plan with no limit; people per event always has one, Enterprise's the technical ceiling. */
export interface PlanSample {
  load: Load;
  plan: 'Free' | 'Enterprise';
  status: Status;
  billed: Billed;
  liveEvents: { used: number; allowed: number | null };
  seats: { used: number; allowed: number | null };
  peoplePerEvent: number;
  manages: boolean;
}

const FREE: PlanSample = {
  load: 'loaded',
  plan: 'Free',
  status: 'active',
  billed: 'card',
  liveEvents: { used: 1, allowed: 2 },
  seats: { used: 3, allowed: 3 },
  peoplePerEvent: 100,
  manages: true,
};

const ENTERPRISE: PlanSample = {
  ...FREE,
  plan: 'Enterprise',
  liveEvents: { used: 3, allowed: null },
  seats: { used: 7, allowed: null },
  peoplePerEvent: 10_000,
};

export function planSample(state: PlanState): PlanSample {
  switch (state) {
    case 'enterprise':
      return ENTERPRISE;
    case 'overdue':
      return { ...ENTERPRISE, status: 'past_due', billed: 'contract' };
    case 'pastDue':
      return { ...ENTERPRISE, status: 'past_due' };
    case 'readOnly':
      return { ...ENTERPRISE, status: 'read_only' };
    case 'over':
      return { ...FREE, liveEvents: { used: 3, allowed: 2 }, seats: { used: 2, allowed: 3 } };
    case 'reader':
      return { ...FREE, manages: false };
    case 'loading':
    case 'failed':
      return { ...FREE, load: state };
    case 'free':
      return FREE;
  }
}

const plural = new Intl.PluralRules('en');

function counted(count: number, one: string, other: string): string {
  return `${count} ${plural.select(count) === 'one' ? one : other}`;
}

/** The noun agrees with the number before it; over its allowance a count reads as it is. */
export function liveEventsFigure({ used, allowed }: PlanSample['liveEvents']): string {
  if (allowed == null) return `${counted(used, 'live event', 'live events')} · ${PW.unlimited}`;

  return `${used} of ${counted(allowed, 'live event', 'live events')}`;
}

export function seatsFigure({ used, allowed }: PlanSample['seats']): string {
  if (allowed == null) return `${counted(used, 'team seat', 'team seats')} · ${PW.unlimited}`;

  return `${used} of ${counted(allowed, 'team seat', 'team seats')}`;
}

export function peopleFigure(allowance: number): string {
  return `Up to ${allowance.toLocaleString('en')} ${allowance === 1 ? 'person' : 'people'} per event`;
}

export const PW = {
  title: 'Plan',
  row: 'Plan',
  rowLine: 'Your plan and what it allows',
  allows: 'What the plan allows',
  liveEvents: 'Live events',
  seats: 'Team seats',
  peoplePerEvent: 'People per event',
  liveEventsSource: 'Events live now. Drafts and finished events do not count.',
  seatsSource: 'Active members and invitations waiting.',
  peopleSource: 'Guests and companion places on one event.',
  ceilingSource: 'The most any event can hold, on every plan.',
  unlimited: 'Unlimited',
  paymentFailed: 'Payment failed',
  paymentOverdue: 'Payment overdue',
  readOnly: 'Read-only',
  readOnlyLine: 'Read-only until the payment is made. Live events are running normally.',
  manages: 'The plan cannot be changed in the app.',
  asks: 'Ask someone who manages billing to change the plan.',
  loading: 'Loading the plan…',
  failed: 'The plan did not load.',
  failedLine: 'Check your connection and try again. Nothing about your plan has changed.',
} as const;

/** Only a subscription that is not active shows a status, in the web's words (sc-3934). */
export function statusOf(
  sample: Pick<PlanSample, 'status' | 'billed'>,
): { word: string; shape: 'alert' | 'lock'; line: string | null } | null {
  if (sample.status === 'active') return null;
  if (sample.status === 'read_only')
    return { word: PW.readOnly, shape: 'lock', line: PW.readOnlyLine };

  return {
    word: sample.billed === 'contract' ? PW.paymentOverdue : PW.paymentFailed,
    shape: 'alert',
    line: null,
  };
}

/** One line below the rows, for whoever reads it; billing.manage is never told to ask. */
export function readerLine(manages: boolean): string {
  return manages ? PW.manages : PW.asks;
}

export interface PlanRowWords {
  key: 'liveEvents' | 'seats' | 'peoplePerEvent';
  label: string;
  figure: string;
  source: string;
}

export function planRows(sample: PlanSample): PlanRowWords[] {
  return [
    {
      key: 'liveEvents',
      label: PW.liveEvents,
      figure: liveEventsFigure(sample.liveEvents),
      source: PW.liveEventsSource,
    },
    { key: 'seats', label: PW.seats, figure: seatsFigure(sample.seats), source: PW.seatsSource },
    {
      key: 'peoplePerEvent',
      label: PW.peoplePerEvent,
      figure: peopleFigure(sample.peoplePerEvent),
      source: sample.plan === 'Enterprise' ? PW.ceilingSource : PW.peopleSource,
    },
  ];
}

export const PLAN_PATH = '/demo/settings/plan';

export function planHref(state: PlanState | null): string {
  return state == null || state === 'free' ? PLAN_PATH : `${PLAN_PATH}?state=${state}`;
}

/** A role that reads billing and does not manage it, so its line is the Ask one. */
export const READER = {
  name: 'Kofi Mensah',
  initials: 'KM',
  email: 'kofi@ire.events',
  role: 'Finance',
} as const;

const BOARD: Record<PlanState, readonly [string, string]> = {
  free: ['Free', '1 of 2 live events, 3 of 3 team seats, up to 100 people'],
  enterprise: ['Enterprise', 'Unlimited events and seats, up to 10,000 people per event'],
  overdue: ['A contract, payment overdue', 'Payment overdue, no sentence and no date'],
  pastDue: ['Past due, on a card', 'Payment failed, no Update payment method'],
  readOnly: ['Read-only', 'Read-only, with sc-3937’s line'],
  over: ['A count over its allowance', '3 of 2 live events, as it is'],
  reader: ['Without billing.manage', 'Ask someone who manages billing to change the plan.'],
  loading: ['Loading', 'Loading the plan…'],
  failed: ['Did not load', 'The plan did not load, Try again'],
};

export const PLAN_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...PLAN_STATES.map((state) => ({
    title: `Plan · ${BOARD[state][0]}`,
    what: BOARD[state][1],
    href: planHref(state),
  })),
  {
    title: 'Settings without the row',
    what: 'No billing.read: Plan is absent, not disabled',
    href: '/demo/settings?as=member',
  },
  {
    title: 'Plan · the largest text size',
    what: 'Set the phone to its largest text size first: rows wrap, nothing cut, the page scrolls',
    href: planHref('over'),
  },
];
