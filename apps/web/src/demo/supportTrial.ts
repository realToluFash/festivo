import type { DemoLink } from './settings.ts';
import { type Change, type SupportBilling, day, sampleFor } from './supportBilling.ts';

/** sc-147457: Staff give an organisation one 30-day Enterprise trial and extend it once, on sc-3952's Billing page. */
export const SUPPORT_TRIAL_STATES = [
  'trialStart',
  'trialHad',
  'trialPaid',
  'trialOn',
  'trialExtend',
  'trialExtendedOnce',
  'trialInvalid',
  'trialNoBilling',
] as const;

export type SupportTrialState = (typeof SUPPORT_TRIAL_STATES)[number];

export function trialStateOf(raw: string | null): SupportTrialState | null {
  return SUPPORT_TRIAL_STATES.find((state) => state === raw) ?? null;
}

/** The catalogue's trial (sc-3928, owner 19 Oct): its length, and the most one extension adds. The product reads both from the catalogue. */
export const TRIAL_DAYS = 30;
export const MOST_EXTEND_DAYS = 30;

export const NOW = '2026-12-11T10:42:00Z';
export const AGENT = 'Ana Lima';

export type Trial =
  | { kind: 'never' }
  | { kind: 'on'; ends: string; extendedBy: number | null }
  | { kind: 'had' }
  | { kind: 'paid' };

const DAY_MS = 86_400_000;

export function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString().replace('.000Z', 'Z');
}

export function atLine(iso: string): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(iso));

  return `${day(iso)}, ${time} UTC`;
}

const ON_TRIAL_STARTED = '2026-12-01T09:30:00Z';
const ON_TRIAL_ENDS = addDays(ON_TRIAL_STARTED, TRIAL_DAYS);
const ADA = 'Ada Okafor';

const ON_TRIAL_HISTORY: readonly Change[] = [
  {
    id: 't3',
    at: ON_TRIAL_STARTED,
    kind: 'period_end',
    from: null,
    to: ON_TRIAL_ENDS.slice(0, 10),
    agent: { name: ADA, reason: 'Enterprise trial agreed on a sales call, ticket 4188' },
  },
  {
    id: 't2',
    at: ON_TRIAL_STARTED,
    kind: 'plan',
    from: 'free',
    to: 'enterprise',
    agent: { name: ADA, reason: 'Enterprise trial agreed on a sales call, ticket 4188' },
  },
  { id: 't1', at: '2026-11-20T16:04:00Z', kind: 'plan', from: null, to: 'free', agent: null },
];

const HAD_HISTORY: readonly Change[] = [
  {
    id: 'h3',
    at: '2026-11-30T08:00:00Z',
    kind: 'plan',
    from: 'enterprise',
    to: 'free',
    agent: null,
  },
  {
    id: 'h2',
    at: '2026-10-31T08:00:00Z',
    kind: 'plan',
    from: 'free',
    to: 'enterprise',
    agent: { name: ADA, reason: 'Trial for a 600-guest gala, ticket 3921' },
  },
  { id: 'h1', at: '2026-06-02T11:20:00Z', kind: 'plan', from: null, to: 'free', agent: null },
];

function free(): SupportBilling {
  const base = sampleFor('free', null);
  if (base == null) throw new Error('The Free sample is missing.');

  return base;
}

function filled(): SupportBilling {
  const base = sampleFor('filled', null);
  if (base == null) throw new Error('The filled sample is missing.');

  return base;
}

/** The organisation each state opens on: Free never trialled, Free after its trial, paid, or on a trial. */
export function trialSampleFor(state: SupportTrialState): SupportBilling {
  switch (state) {
    case 'trialStart':
    case 'trialNoBilling':
      return free();
    case 'trialHad':
      return {
        ...free(),
        organisation: { id: 'org-sol', name: 'Casa Sol' },
        organisations: [{ id: 'org-sol', name: 'Casa Sol' }],
        contact: 'eventos@casasol.mx',
        customerRef: null,
        history: HAD_HISTORY,
      };
    case 'trialPaid':
      return filled();
    case 'trialExtendedOnce':
      return extendedOnce().billing;
    default:
      return onTrial();
  }
}

function onTrial(): SupportBilling {
  return {
    ...free(),
    organisation: { id: 'org-brisa', name: 'Atelier Brisa' },
    organisations: [{ id: 'org-brisa', name: 'Atelier Brisa' }],
    contact: 'ola@atelierbrisa.pt',
    customerRef: null,
    plan: 'enterprise',
    periodStart: ON_TRIAL_STARTED.slice(0, 10),
    periodEnd: ON_TRIAL_ENDS.slice(0, 10),
    lastPeriodStart: '2026-11-20',
    history: ON_TRIAL_HISTORY,
    ledger: [],
    balance: 0,
    invoices: [],
  };
}

const NOT_EXTENDED: Extract<Trial, { kind: 'on' }> = {
  kind: 'on',
  ends: ON_TRIAL_ENDS,
  extendedBy: null,
};

/** The same trial after Extend gave it 14 days on 9 Dec, so its period, History and Trial line agree. */
function extendedOnce(): { billing: SupportBilling; trial: Trial } {
  return extended(
    onTrial(),
    NOT_EXTENDED,
    14,
    'Their board meets on 12 Jan to sign, ticket 4302',
    '2026-12-09T14:12:00Z',
  );
}

/** Whether the organisation can start a trial, is on one, has had one, or pays: what the API knows from the subscription and its trial (AC, not yet built). */
export function trialFor(state: SupportTrialState | null, billing: SupportBilling): Trial {
  switch (state) {
    case 'trialHad':
      return { kind: 'had' };
    case 'trialOn':
    case 'trialExtend':
    case 'trialInvalid':
      return NOT_EXTENDED;
    case 'trialExtendedOnce':
      return extendedOnce().trial;
    default:
      return billing.plan === 'free' ? { kind: 'never' } : { kind: 'paid' };
  }
}

export function started(
  billing: SupportBilling,
  reason: string,
  now: string,
): { billing: SupportBilling; trial: Trial } {
  const ends = addDays(now, TRIAL_DAYS);
  const agent = { name: AGENT, reason };
  const rows: Change[] = [
    { id: 'new-end', at: now, kind: 'period_end', from: null, to: ends.slice(0, 10), agent },
    { id: 'new-plan', at: now, kind: 'plan', from: 'free', to: 'enterprise', agent },
  ];

  return {
    billing: {
      ...billing,
      plan: 'enterprise',
      status: 'active',
      source: 'manual',
      interval: null,
      periodStart: now.slice(0, 10),
      periodEnd: ends.slice(0, 10),
      history: [...rows, ...billing.history],
    },
    trial: { kind: 'on', ends, extendedBy: null },
  };
}

export function extended(
  billing: SupportBilling,
  trial: Extract<Trial, { kind: 'on' }>,
  days: number,
  reason: string,
  now: string,
): { billing: SupportBilling; trial: Trial } {
  const ends = addDays(trial.ends, days);
  const row: Change = {
    id: 'new-extend',
    at: now,
    kind: 'period_end',
    from: trial.ends.slice(0, 10),
    to: ends.slice(0, 10),
    agent: { name: AGENT, reason },
  };

  return {
    billing: { ...billing, periodEnd: ends.slice(0, 10), history: [row, ...billing.history] },
    trial: { kind: 'on', ends, extendedBy: days },
  };
}

export interface ExtendForm {
  days: string;
  reason: string;
}

export type ExtendField = keyof ExtendForm;
export type ExtendErrors = Partial<Record<ExtendField, string>>;

export const TRIAL_REFUSALS = {
  reason: 'Enter a reason.',
  days: `Enter the number of days, from 1 to ${String(MOST_EXTEND_DAYS)}.`,
  daysRange: `Enter a whole number of days from 1 to ${String(MOST_EXTEND_DAYS)}.`,
  had: 'This organisation has had its trial.',
  paid: 'Only an organisation on Free can start a trial.',
  extendedOnce: 'This trial has been extended once already.',
};

const WHOLE = /^\d+$/u;

export function daysOf(raw: string): number | null {
  const trimmed = raw.trim();
  if (!WHOLE.test(trimmed)) return null;
  const days = Number(trimmed);

  return days >= 1 && days <= MOST_EXTEND_DAYS ? days : null;
}

export function checkReason(reason: string): string | null {
  return reason.trim() === '' ? TRIAL_REFUSALS.reason : null;
}

export function checkExtend(form: ExtendForm): ExtendErrors {
  const errors: ExtendErrors = {};
  if (form.days.trim() === '') errors.days = TRIAL_REFUSALS.days;
  else if (daysOf(form.days) == null) errors.days = TRIAL_REFUSALS.daysRange;
  const reason = checkReason(form.reason);
  if (reason != null) errors.reason = reason;

  return errors;
}

export function extendFormFor(state: SupportTrialState | null): ExtendForm {
  if (state === 'trialExtend')
    return { days: '14', reason: 'Their board meets on 12 Jan to sign, ticket 4302' };
  if (state === 'trialInvalid') return { days: '45', reason: '' };

  return { days: '', reason: '' };
}

export function startReasonFor(state: SupportTrialState | null): string {
  return state === 'trialStart'
    ? 'Trial agreed on a sales call with Lucía Ortega, ticket 4296'
    : '';
}

/** The line the organisation's Audit log gains: its actor is Soirely support, never the agent. */
export function auditLine(
  kind: 'start' | 'extend',
  before: string | null,
  after: string,
  reason: string,
  days?: number,
): string {
  return kind === 'start'
    ? `Started an Enterprise trial · Soirely support · Free → Enterprise, until ${day(after)} · Reason: ${reason}`
    : `Extended the Enterprise trial by ${String(days ?? 0)} ${days === 1 ? 'day' : 'days'} · Soirely support · ends ${day(before ?? after)} → ${day(after)} · Reason: ${reason}`;
}

export const TRIAL_WORDS = {
  fact: 'Trial',
  start: 'Start Enterprise trial…',
  extend: 'Extend trial…',
  never: 'Never had one. It can have one 30-day Enterprise trial.',
  onEnds: (iso: string) => `Enterprise trial, ends ${atLine(iso)}`,
  notExtended: 'Not extended. It can be extended once, by up to 30 days.',
  extendedBy: (days: number) => `Extended by ${String(days)} ${days === 1 ? 'day' : 'days'}.`,
  startTitle: 'Start Enterprise trial',
  startVerb: 'Start trial',
  extendTitle: 'Extend trial',
  extendVerb: 'Extend',
  organisation: 'Organisation',
  plan: 'Plan',
  planChange: 'Free to Enterprise',
  source: 'Source',
  sourceLine: 'Manual, no card',
  ends: 'Ends',
  endsIn: (iso: string) => `${atLine(iso)} · ${String(TRIAL_DAYS)} days from now`,
  endsNow: 'Ends now',
  days: 'Days to add',
  daysHelp: `From 1 to ${String(MOST_EXTEND_DAYS)}. A trial can be extended once.`,
  newEnd: (iso: string) => `New end: ${atLine(iso)}`,
  newEndNone: `New end: shown once the days are from 1 to ${String(MOST_EXTEND_DAYS)}.`,
  reason: 'Reason',
  reasonHelp:
    'Kept with your name for Soirely staff. The organisation’s Audit log shows Soirely support.',
  startLine: (org: string) =>
    `Enterprise’s settings unlock at once. ${org}’s owners are emailed now, with the end date, and 3 days before it ends. At the end it returns to Free, and nothing is deleted.`,
  extendLine: 'The 3-days email moves to 3 days before the new end.',
  startedNotice: (org: string, iso: string) =>
    `${org} is on an Enterprise trial until ${day(iso)}.`,
  extendedNotice: (iso: string) => `The trial now ends on ${day(iso)}.`,
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
};

const NAMES: Record<SupportTrialState, string> = {
  trialStart: 'Start Enterprise trial on a Free organisation never trialled: a reason, no card',
  trialHad: 'Free after its trial: no Start, “This organisation has had its trial.”',
  trialPaid: 'On a paid plan: “Only an organisation on Free can start a trial.”',
  trialOn: 'On a trial, not extended: Extend trial in the card’s header',
  trialExtend: 'Extend trial: 14 days and a reason, with the new end',
  trialExtendedOnce: 'Extended once: no Extend, “This trial has been extended once already.”',
  trialInvalid: 'Extend trial refused under the fields: 45 days, and no reason',
  trialNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportTrialAt = (state: SupportTrialState) => `/demo/support/billing?state=${state}`;

export const SUPPORT_TRIAL_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Enterprise trial on Billing in the support console (sc-147457)',
    states: SUPPORT_TRIAL_STATES.map((state) => ({
      to: supportTrialAt(state),
      name: NAMES[state],
    })),
  },
  {
    name: 'The trial on the customer’s Plan and billing (sc-147457)',
    states: [
      {
        to: '/demo/settings/plan-and-billing?state=trial',
        name: 'On an Enterprise trial, an Owner',
      },
      {
        to: '/demo/settings/plan-and-billing?state=trial&lang=fr',
        name: 'On an Enterprise trial, in French: the date in the locale’s style',
      },
      {
        to: '/demo/settings/plan-and-billing?state=trial&as=julien',
        name: 'On an Enterprise trial, an Administrator',
      },
    ],
  },
];
