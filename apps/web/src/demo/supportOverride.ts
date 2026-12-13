import {
  CATALOGUE,
  COMPARE_WORDS,
  FEATURE_ORDER,
  LIMIT_ORDER,
  type PlanKey,
} from './comparePlans.ts';
import type { DemoLink } from './settings.ts';
import { day, whole } from './supportBilling.ts';

/** sc-147454: Support lifts one limit or turns on one feature for one organisation, for at most 30 days, on sc-3952's Billing page. */
export const SUPPORT_OVERRIDE_STATES = [
  'overrides',
  'overrideAdd',
  'overrideBlank',
  'overrideInvalid',
  'overrideTaken',
  'overrideEnd',
  'overrideNoBilling',
] as const;

export type SupportOverrideState = (typeof SUPPORT_OVERRIDE_STATES)[number];

export function overrideStateOf(raw: string | null): SupportOverrideState | null {
  return SUPPORT_OVERRIDE_STATES.find((state) => state === raw) ?? null;
}

/** The catalogue's longest override, in days (sc-3928, owner 19 Oct): the product reads it from the catalogue. */
export const MOST_DAYS = 30;

export const TODAY = '2026-12-11';
export const NOW = '2026-12-11T10:42:00Z';
export const AGENT = 'Ana Lima';

type LimitKey = (typeof LIMIT_ORDER)[number];
type FeatureKey = (typeof FEATURE_ORDER)[number];

export type Target = { kind: 'limit'; key: LimitKey } | { kind: 'feature'; key: FeatureKey };

export type Value = number | boolean;

export interface Ended {
  /** Null when it ended on its date. */
  by: string | null;
  at: string;
  reason: string | null;
}

export interface Override {
  id: string;
  target: Target;
  planValue: Value | 'unlimited';
  value: Value;
  ends: string;
  agent: string;
  reason: string;
  ended: Ended | null;
}

const WORDS = COMPARE_WORDS.en;

export function targetId(target: Target): string {
  return `${target.kind}:${target.key}`;
}

export function targetName(target: Target): string {
  return target.kind === 'limit' ? WORDS.limits[target.key] : WORDS.features[target.key];
}

export function planValueOf(plan: PlanKey, target: Target): Value | 'unlimited' {
  const terms = CATALOGUE[plan];

  return target.kind === 'limit' ? terms.limits[target.key] : terms.features.includes(target.key);
}

/** Credits each month is a grant into a balance, not a cap, so it is not overridden (sc-147454, #164337). */
export const LIMIT_TARGETS: readonly Target[] = LIMIT_ORDER.filter((key) => key !== 'credits').map(
  (key) => ({ kind: 'limit', key }),
);
export const FEATURE_TARGETS: readonly Target[] = FEATURE_ORDER.map((key) => ({
  kind: 'feature',
  key,
}));

export function targetFrom(id: string): Target | null {
  return [...LIMIT_TARGETS, ...FEATURE_TARGETS].find((one) => targetId(one) === id) ?? null;
}

/** What Add override offers (pm, 11 Dec): the limits the plan caps and the features it has Off; an override only lifts. Never on Enterprise, guests are already erased at 365 days, so Guest data deletion has nothing to lift (sc-150569, pm 13 Dec). */
export function liftable(
  plan: PlanKey,
  neverEnterprise: boolean,
): {
  limits: readonly Target[];
  features: readonly Target[];
} {
  return {
    limits: LIMIT_TARGETS.filter((one) => planValueOf(plan, one) !== 'unlimited'),
    features: FEATURE_TARGETS.filter(
      (one) =>
        planValueOf(plan, one) === false && !(neverEnterprise && one.key === 'guest_data_deletion'),
    ),
  };
}

function liftableFrom(id: string, plan: PlanKey, neverEnterprise: boolean): Target | null {
  const { limits, features } = liftable(plan, neverEnterprise);

  return [...limits, ...features].find((one) => targetId(one) === id) ?? null;
}

export function valueWords(value: Value | 'unlimited'): string {
  if (value === 'unlimited') return WORDS.unlimited;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';

  return whole(value);
}

function addDays(iso: string, days: number): string {
  const at = new Date(`${iso}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);

  return at.toISOString().slice(0, 10);
}

export function endsWindow(today: string): { first: string; last: string } {
  return { first: addDays(today, 1), last: addDays(today, MOST_DAYS) };
}

export function endsLine(iso: string): string {
  return `${day(iso)}, 23:59 UTC`;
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

export interface OverrideForm {
  target: string;
  amount: string;
  ends: string;
  reason: string;
}

export type OverrideField = 'target' | 'value' | 'ends' | 'reason';
export type OverrideErrors = Partial<Record<OverrideField, string>>;

export const BLANK_OVERRIDE: OverrideForm = {
  target: '',
  amount: '',
  ends: '',
  reason: '',
};

export const OVERRIDE_REFUSALS = {
  target: 'Pick what to override.',
  amount: 'Enter the new value.',
  whole: 'Enter a whole number.',
  more: (plan: string) => `Enter more than the plan’s ${plan}.`,
  ends: 'Enter the date it ends.',
  taken: 'End the active override first.',
  reason: 'Enter the reason.',
  early: (first: string) => `Pick a date from tomorrow, ${day(first)}.`,
  late: (last: string) => `Pick a date up to ${day(last)}, ${String(MOST_DAYS)} days from today.`,
};

const WHOLE = /^\d+$/u;

/** What Add override refuses before it sends, each under its own field; the server refuses the same, in the same words and places. */
export function checkOverride(
  form: OverrideForm,
  plan: PlanKey,
  today: string,
  active: readonly Override[],
  neverEnterprise: boolean,
): OverrideErrors {
  const errors: OverrideErrors = {};
  const target = liftableFrom(form.target, plan, neverEnterprise);
  const { first, last } = endsWindow(today);
  const R = OVERRIDE_REFUSALS;

  if (target == null) errors.target = R.target;
  else if (active.some((one) => targetId(one.target) === form.target)) errors.target = R.taken;

  const amount = form.amount.trim();
  const planValue = target == null ? null : planValueOf(plan, target);
  if (target?.kind !== 'feature') {
    if (amount === '') errors.value = R.amount;
    else if (!WHOLE.test(amount)) errors.value = R.whole;
    else if (typeof planValue === 'number' && Number(amount) <= planValue)
      errors.value = R.more(valueWords(planValue));
  }

  if (form.ends === '') errors.ends = R.ends;
  else if (form.ends < first) errors.ends = R.early(first);
  else if (form.ends > last) errors.ends = R.late(last);

  if (form.reason.trim() === '') errors.reason = R.reason;

  return errors;
}

export function overrideOf(
  form: OverrideForm,
  plan: PlanKey,
  id: string,
  neverEnterprise: boolean,
): Override | null {
  const target = liftableFrom(form.target, plan, neverEnterprise);
  if (target == null) return null;

  return {
    id,
    target,
    planValue: planValueOf(plan, target),
    value: target.kind === 'feature' ? true : Number(form.amount.trim()),
    ends: form.ends,
    agent: AGENT,
    reason: form.reason.trim(),
    ended: null,
  };
}

export function endNow(override: Override, reason: string): Override {
  return { ...override, ended: { by: AGENT, at: NOW, reason: reason.trim() } };
}

const LIVE_EVENTS: Target = { kind: 'limit', key: 'liveEvents' };
const AUDIT_LOG: Target = { kind: 'feature', key: 'audit_log' };
const EMAILS: Target = { kind: 'limit', key: 'emails' };
const ASSISTANT: Target = { kind: 'limit', key: 'assistant' };

export const SAMPLE_OVERRIDES: readonly Override[] = [
  {
    id: 'o4',
    target: LIVE_EVENTS,
    planValue: 2,
    value: 4,
    ends: '2026-12-18',
    agent: 'Ada Okafor',
    reason: 'Two weddings on 19 Dec while they move to Enterprise, ticket 4210',
    ended: null,
  },
  {
    id: 'o3',
    target: AUDIT_LOG,
    planValue: false,
    value: true,
    ends: '2026-12-31',
    agent: AGENT,
    reason: 'A client asked who changed their guest list, ticket 4231',
    ended: null,
  },
  {
    id: 'o2',
    target: EMAILS,
    planValue: 2_500,
    value: 5_000,
    ends: '2026-12-20',
    agent: 'Ada Okafor',
    reason: 'Save-the-dates for a 1,800-guest gala, ticket 4166',
    ended: {
      by: AGENT,
      at: '2026-12-09T14:20:00Z',
      reason: 'The gala moved to March; the customer asked to stop it',
    },
  },
  {
    id: 'o1',
    target: ASSISTANT,
    planValue: 5,
    value: 20,
    ends: '2026-11-30',
    agent: AGENT,
    reason: 'Trying the assistant before an Enterprise call, ticket 4102',
    ended: { by: null, at: '2026-11-30T23:59:00Z', reason: null },
  },
];

export const ADD_FORM: OverrideForm = {
  target: targetId(EMAILS),
  amount: '4000',
  ends: '2026-12-24',
  reason: 'Christmas newsletter to 3,400 guests, ticket 4252',
};

export const INVALID_FORM: OverrideForm = {
  target: targetId(EMAILS),
  amount: '2500',
  ends: '2027-01-20',
  reason: '',
};

export const TAKEN_FORM: OverrideForm = {
  target: targetId(LIVE_EVENTS),
  amount: '6',
  ends: '2026-12-22',
  reason: 'A third wedding booked for 21 Dec, ticket 4255',
};

export function formFor(state: SupportOverrideState): OverrideForm {
  if (state === 'overrideAdd') return ADD_FORM;
  if (state === 'overrideInvalid') return INVALID_FORM;
  if (state === 'overrideTaken') return TAKEN_FORM;

  return BLANK_OVERRIDE;
}

/** How the organisation's Audit log reads an add or an end: its actor is Soirely support, never the agent. */
export function auditLine(override: Override): string {
  const name = targetName(override.target);
  const plan = valueWords(override.planValue);
  const given = valueWords(override.value);

  return override.ended == null
    ? `Added an override of ${name} · Soirely support · ${plan} → ${given}, until ${day(override.ends)} · Reason: ${override.reason}`
    : `Ended the override of ${name} · Soirely support · ${given} → ${plan} · Reason: ${override.ended.reason ?? ''}`;
}

export const OVERRIDE_WORDS = {
  add: 'Add override…',
  title: 'Add override',
  verb: 'Add',
  what: 'What',
  pick: 'Pick a limit or a feature',
  limits: 'Limits',
  features: 'Features',
  newValue: 'New value',
  wholeHelp: (plan: string) => `A whole number more than the plan’s ${plan}.`,
  wholeHelpBare: 'A whole number more than the plan’s value.',
  on: 'On',
  onFoot: 'The plan has it Off. An override only turns a feature on.',
  ends: 'Ends',
  endsHelp: (first: string, last: string) =>
    `From ${day(first)} to ${day(last)}. It ends at 23:59 UTC on that date.`,
  reason: 'Reason',
  reasonHelp:
    'Kept with your name for Soirely staff. The organisation’s Audit log shows Soirely support.',
  emailed: (org: string) =>
    `${org}’s owners are emailed when it starts, 3 days before it ends, and if it is ended early.`,
  active: 'Active',
  ended: 'Ended',
  none: 'None',
  noActive: 'No active override.',
  values: (plan: string, given: string) => `Plan’s value ${plan} · New value ${given}`,
  ends_: (iso: string) => `Ends ${endsLine(iso)}`,
  by: (agent: string, reason: string) => `By ${agent} · Reason: ${reason}`,
  endedBy: (agent: string, at: string, reason: string) =>
    `Ended by ${agent} · ${at} · Reason: ${reason}`,
  onItsDate: (at: string) => `On its date · ${at}`,
  endNow: 'End now…',
  endNowName: (name: string) => `End now: ${name}…`,
  endTitle: (name: string) => `End the ${name} override now?`,
  endLine: (org: string, plan: string) =>
    `${org} goes back to the plan’s ${plan} within a minute. What was made under the override stays; making more is refused. The owners are emailed that it has ended.`,
  endKeep: 'Keep it running',
  endGo: 'End it now',
  added: 'Override added. It applies within a minute.',
  endedNotice: 'Override ended. The plan’s value applies again within a minute.',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
};

const NAMES: Record<SupportOverrideState, string> = {
  overrides: 'Overrides: two active, two ended, End now on each active one',
  overrideAdd: 'Add override, filled: Emails each month to 4,000 until 24 Dec',
  overrideBlank: 'Add override pressed with nothing filled: each field says what it needs',
  overrideInvalid: 'Add override refused: not more than the plan’s 2,500, over 30 days, no reason',
  overrideTaken: 'Add override refused: Live events has one, End the active override first',
  overrideEnd: 'End now on Live events, asking for a reason',
  overrideNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportOverrideAt = (state: SupportOverrideState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_OVERRIDE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Overrides on Billing in the support console (sc-147454)',
    states: SUPPORT_OVERRIDE_STATES.map((state) => ({
      to: supportOverrideAt(state),
      name: NAMES[state],
    })),
  },
];
