import { moneyLanguage, numberFormat, readWhole } from '@soirely/domain';

import { type Currency, money } from './billing.ts';
import { CATALOGUE, type PlanKey } from './comparePlans.ts';
import { CREDITS_WORDS, type LedgerEntry, ledgerLines } from './credits.ts';
import type { DemoLink } from './settings.ts';

/** sc-3952: Support sees an organisation's billing on one page, `/support/organisations/<id>/billing`. Read only. */
export const SUPPORT_BILLING_STATES = [
  'filled',
  'free',
  'empty',
  'sectionFailed',
  'notFound',
  'contractCancelled',
] as const;

export type SupportBillingState = (typeof SUPPORT_BILLING_STATES)[number];

export function supportBillingStateOf(raw: string | null): SupportBillingState {
  return SUPPORT_BILLING_STATES.find((state) => state === raw) ?? 'filled';
}

export const LOCALE = 'en-GB';

export type Source = 'paddle' | 'stripe' | 'apple' | 'google' | 'invoice' | 'manual';
export type Status = 'active' | 'past_due' | 'read_only' | 'cancelled';
export type Interval = 'month' | 'year';
export type ChangeKind =
  | 'plan'
  | 'period_end'
  | 'period_start'
  | 'status'
  | 'catalogue_version'
  | 'billing_interval'
  | 'scheduled_plan'
  | 'billing_account';
/** `cancelled`: sc-174735, a card payment for days a contract already covers, so not owed. */
export type InvoiceStatus = 'due' | 'failed' | 'paid' | 'refunded' | 'cancelled';
export type MeterKind = 'email' | 'sms' | 'whatsapp' | 'ai_request' | 'storage_bytes';
export type HeldChannel = 'sms' | 'whatsapp';

/** One row of `subscription_changes` (sc-3927): an agent's change carries its label and reason. */
export interface Change {
  id: string;
  at: string;
  kind: ChangeKind;
  from: string | null;
  to: string | null;
  agent: { name: string; reason: string } | null;
}

export interface Invoice {
  id: string;
  number: string;
  issued: string;
  total: number;
  status: InvoiceStatus;
}

/** What the Subscription card says once one of its header actions has changed it: the notice, and the line the API adds to the Audit log. */
export interface Told {
  words: string;
  audit: string;
}

export interface MeterRow {
  kind: MeterKind;
  now: number;
  last: number | null;
}

export interface Held {
  id: string;
  event: string;
  channel: HeldChannel;
  count: number;
}

export interface OrgOnAccount {
  id: string;
  name: string;
}

export interface SupportBilling {
  organisation: OrgOnAccount;
  plan: PlanKey;
  status: Status;
  plansVersion: { name: string; from: string };
  interval: Interval | null;
  periodStart: string;
  periodEnd: string | null;
  lastPeriodStart: string;
  source: Source;
  history: readonly Change[];
  currency: Currency;
  contact: string;
  organisations: readonly OrgOnAccount[];
  customerRef: string | null;
  subscriptionRef: string | null;
  invoices: readonly Invoice[];
  meter: readonly MeterRow[];
  balance: number;
  ledger: readonly LedgerEntry[];
  held: readonly Held[];
}

export type Section =
  | 'subscription'
  | 'account'
  | 'rail'
  | 'invoices'
  | 'cancellations'
  | 'usage'
  | 'credits'
  | 'held'
  | 'overrides';

const PLANS_19_OCT = { name: '2026-10-19', from: '2026-10-19' };

const IRE: OrgOnAccount = { id: 'org-ire', name: 'Ìrè Events' };
const IRE_WEDDINGS: OrgOnAccount = { id: 'org-ire-weddings', name: 'Ìrè Weddings' };
const LUMEN: OrgOnAccount = { id: 'org-lumen', name: 'Casa Lumen' };
/** sc-177945: a 60-character name with spaces and a 40-character one without, to show the Billing account card's links reflowing at 320 CSS px. */
const COLLECTIVE: OrgOnAccount = {
  id: 'org-collective',
  name: 'Hospitality and Events Collectives of Greater Manchester Ltd',
};
const OMOTOLA: OrgOnAccount = {
  id: 'org-omotola',
  name: 'OmotolaCelebrationsAndHospitalityLagosNG',
};

const FILLED: SupportBilling = {
  organisation: IRE,
  plan: 'enterprise',
  status: 'active',
  plansVersion: PLANS_19_OCT,
  interval: 'month',
  periodStart: '2026-11-14',
  periodEnd: '2026-12-14',
  lastPeriodStart: '2026-10-14',
  source: 'paddle',
  history: [
    {
      id: 'h5',
      at: '2026-12-01T10:42:00Z',
      kind: 'catalogue_version',
      from: '2026-09-01',
      to: '2026-10-19',
      agent: {
        name: 'Ada Okafor',
        reason: 'Customer asked for the new email allowance, ticket 4127',
      },
    },
    {
      id: 'h4',
      at: '2026-11-14T00:00:00Z',
      kind: 'period_end',
      from: '2026-11-14',
      to: '2026-12-14',
      agent: null,
    },
    {
      id: 'h3',
      at: '2026-10-02T08:15:00Z',
      kind: 'status',
      from: 'past_due',
      to: 'active',
      agent: null,
    },
    {
      id: 'h2',
      at: '2026-09-14T13:05:00Z',
      kind: 'billing_interval',
      from: null,
      to: 'month',
      agent: null,
    },
    {
      id: 'h1',
      at: '2026-09-14T13:05:00Z',
      kind: 'plan',
      from: 'free',
      to: 'enterprise',
      agent: null,
    },
  ],
  currency: 'USD',
  contact: 'finance@ire.events',
  organisations: [IRE, IRE_WEDDINGS, COLLECTIVE, OMOTOLA],
  customerRef: 'ctm_01jd8w2q4m7c9x1fz6tb3k5n8r',
  subscriptionRef: 'sub_01jd8w5t0a2e4g6j8m1p3r5t7v',
  invoices: [
    { id: 'i4', number: '2026-11-0418', issued: '2026-11-14', total: 249, status: 'due' },
    { id: 'i3', number: '2026-11-0377', issued: '2026-11-02', total: 40, status: 'paid' },
    { id: 'i2', number: '2026-10-0291', issued: '2026-10-14', total: 249, status: 'paid' },
    { id: 'i1', number: '2026-09-0175', issued: '2026-09-14', total: 249, status: 'refunded' },
  ],
  meter: [
    { kind: 'email', now: 12_480, last: 18_902 },
    { kind: 'sms', now: 1_206, last: 2_311 },
    { kind: 'whatsapp', now: 312, last: 540 },
    { kind: 'ai_request', now: 37, last: 100 },
    { kind: 'storage_bytes', now: 18_400_000_000, last: 17_100_000_000 },
  ],
  balance: 96,
  ledger: [
    { id: 'c7', at: '2026-12-10T19:20:00Z', credits: -372, kind: 'used', channel: 'sms', units: 3 },
    {
      id: 'c6',
      at: '2026-12-09T17:02:00Z',
      credits: -624,
      kind: 'used',
      channel: 'whatsapp',
      units: 312,
    },
    { id: 'c5', at: '2026-12-02T09:30:00Z', credits: 12, kind: 'refunded', of: 'usage' },
    { id: 'c4', at: '2026-11-14T00:00:00Z', credits: 3_000, kind: 'included' },
    { id: 'c3', at: '2026-11-14T00:00:00Z', credits: -1_180, kind: 'lapsed' },
    { id: 'c2', at: '2026-11-02T11:48:00Z', credits: 1_000, kind: 'bought' },
    { id: 'c1', at: '2026-10-20T15:10:00Z', credits: 500, kind: 'granted' },
  ],
  held: [
    { id: 'm2', event: 'Adébáyọ̀ and Kemi’s wedding', channel: 'sms', count: 3 },
    { id: 'm1', event: 'Ìrè Events end of year party', channel: 'whatsapp', count: 14 },
  ],
};

const FREE: SupportBilling = {
  organisation: LUMEN,
  plan: 'free',
  status: 'active',
  plansVersion: PLANS_19_OCT,
  interval: null,
  periodStart: '2026-12-03',
  periodEnd: null,
  lastPeriodStart: '2026-11-03',
  source: 'manual',
  history: [
    { id: 'f1', at: '2026-03-03T09:12:00Z', kind: 'plan', from: null, to: 'free', agent: null },
  ],
  currency: 'EUR',
  contact: 'hola@casalumen.es',
  organisations: [LUMEN],
  customerRef: 'ctm_01jc3n6r9u2x5a8d1g4j7m0p3s',
  subscriptionRef: null,
  invoices: [
    { id: 'fi1', number: '2026-11-0352', issued: '2026-11-21', total: 20, status: 'paid' },
  ],
  meter: [
    { kind: 'email', now: 340, last: 1_212 },
    { kind: 'sms', now: 0, last: 0 },
    { kind: 'whatsapp', now: 22, last: 61 },
    { kind: 'ai_request', now: 5, last: 3 },
    { kind: 'storage_bytes', now: 210_000_000, last: 2_140_000_000 },
  ],
  balance: 412,
  ledger: [
    {
      id: 'fc4',
      at: '2026-12-08T18:40:00Z',
      credits: -44,
      kind: 'used',
      channel: 'whatsapp',
      units: 22,
    },
    { id: 'fc3', at: '2026-12-03T00:00:00Z', credits: 50, kind: 'included' },
    { id: 'fc2', at: '2026-12-03T00:00:00Z', credits: -12, kind: 'lapsed' },
    { id: 'fc1', at: '2026-11-21T10:05:00Z', credits: 500, kind: 'bought' },
  ],
  held: [],
};

const EMPTY: SupportBilling = {
  ...FREE,
  organisation: { id: 'org-new', name: 'Maison Sauvage' },
  periodStart: '2026-12-11',
  lastPeriodStart: '2026-11-11',
  history: [],
  currency: 'EUR',
  contact: 'bonjour@maisonsauvage.fr',
  organisations: [{ id: 'org-new', name: 'Maison Sauvage' }],
  customerRef: null,
  invoices: [],
  meter: [],
  balance: 0,
  ledger: [],
  held: [],
};

const WEDDINGS: SupportBilling = {
  ...FILLED,
  organisation: IRE_WEDDINGS,
  periodStart: '2026-11-30',
  periodEnd: '2026-12-30',
  lastPeriodStart: '2026-10-30',
  history: [
    {
      id: 'w1',
      at: '2026-10-30T09:00:00Z',
      kind: 'plan',
      from: 'free',
      to: 'enterprise',
      agent: null,
    },
  ],
  subscriptionRef: 'sub_01jf2k7m9p1r3t5v7x9z2b4d6f',
  meter: [
    { kind: 'email', now: 2_040, last: 3_310 },
    { kind: 'sms', now: 0, last: 96 },
    { kind: 'whatsapp', now: 58, last: 120 },
    { kind: 'ai_request', now: 4, last: 11 },
    { kind: 'storage_bytes', now: 1_300_000_000, last: null },
  ],
  held: [],
};

const STAFF_CONTRACT = {
  name: 'Ada Okafor',
  reason: 'Yearly Enterprise contract from 2 Nov 2026, ticket 4180',
};

/** sc-174735: the card subscription cancelled when the contract's term started on 2 Nov 2026; its renewal of that day failed. */
const CONTRACT_CANCELLED: SupportBilling = {
  ...FILLED,
  source: 'invoice',
  interval: null,
  periodStart: '2026-11-02',
  periodEnd: '2027-11-01',
  lastPeriodStart: '2026-10-02',
  history: [
    {
      id: 'k6',
      at: '2026-11-02T09:30:00Z',
      kind: 'billing_interval',
      from: 'month',
      to: null,
      agent: STAFF_CONTRACT,
    },
    {
      id: 'k5',
      at: '2026-11-02T09:30:00Z',
      kind: 'status',
      from: 'past_due',
      to: 'active',
      agent: STAFF_CONTRACT,
    },
    {
      id: 'k4',
      at: '2026-11-02T09:30:00Z',
      kind: 'period_end',
      from: '2026-11-02',
      to: '2027-11-01',
      agent: STAFF_CONTRACT,
    },
    {
      id: 'k3',
      at: '2026-11-02T09:30:00Z',
      kind: 'period_start',
      from: '2026-10-02',
      to: '2026-11-02',
      agent: STAFF_CONTRACT,
    },
    {
      id: 'k2',
      at: '2026-10-02T06:00:00Z',
      kind: 'status',
      from: 'active',
      to: 'past_due',
      agent: null,
    },
    {
      id: 'k1',
      at: '2026-09-02T10:20:00Z',
      kind: 'plan',
      from: 'free',
      to: 'enterprise',
      agent: null,
    },
  ],
  invoices: [
    { id: 'ci4', number: '2026-11-0153', issued: '2026-11-02', total: 2_490, status: 'due' },
    { id: 'ci3', number: '2026-11-0152', issued: '2026-11-02', total: 249, status: 'cancelled' },
    { id: 'ci2', number: '2026-10-0145', issued: '2026-10-02', total: 249, status: 'failed' },
    { id: 'ci1', number: '2026-09-0140', issued: '2026-09-02', total: 249, status: 'paid' },
  ],
  ledger: [
    {
      id: 'kc7',
      at: '2026-12-10T19:20:00Z',
      credits: -372,
      kind: 'used',
      channel: 'sms',
      units: 3,
    },
    {
      id: 'kc6',
      at: '2026-12-09T17:02:00Z',
      credits: -624,
      kind: 'used',
      channel: 'whatsapp',
      units: 312,
    },
    { id: 'kc5', at: '2026-12-02T09:30:00Z', credits: 12, kind: 'refunded', of: 'usage' },
    { id: 'kc4', at: '2026-11-02T09:30:00Z', credits: 3_000, kind: 'included' },
    { id: 'kc3', at: '2026-11-02T09:30:00Z', credits: -1_180, kind: 'lapsed' },
    { id: 'kc1', at: '2026-10-20T15:10:00Z', credits: 500, kind: 'granted' },
  ],
};

export function sampleFor(state: SupportBillingState, org: string | null): SupportBilling | null {
  if (state === 'notFound') return null;
  if (state === 'free') return FREE;
  if (state === 'empty') return EMPTY;
  if (state === 'contractCancelled') return CONTRACT_CANCELLED;
  if (org === IRE_WEDDINGS.id) return WEDDINGS;
  if (org === COLLECTIVE.id) return { ...WEDDINGS, organisation: COLLECTIVE };
  if (org === OMOTOLA.id) return { ...WEDDINGS, organisation: OMOTOLA };

  return FILLED;
}

export const FAILED_SECTION: Section = 'usage';

export const SECTION_NAMES: Readonly<Record<Section, string>> = {
  subscription: 'Subscription',
  account: 'Billing account',
  rail: 'Payment rail',
  invoices: 'Payments and invoices',
  cancellations: 'Cancellations',
  usage: 'Usage',
  credits: 'Credits',
  held: 'Held messages',
  overrides: 'Overrides',
};

export const SECTION_ORDER: readonly Section[] = [
  'subscription',
  'account',
  'rail',
  'invoices',
  'cancellations',
  'usage',
  'credits',
  'held',
  'overrides',
];

export const NONE_YET: Readonly<
  Record<Exclude<Section, 'account' | 'overrides' | 'cancellations'>, string>
> = {
  subscription: 'No changes yet.',
  rail: 'No payment provider. This subscription is manual.',
  invoices: 'No invoices yet.',
  usage: 'Nothing used this period or last.',
  credits: 'No credit entries yet.',
  held: 'No messages held.',
};

export const PLAN_NAMES: Readonly<Record<PlanKey, string>> = {
  free: 'Free',
  solo: 'Solo',
  agency: 'Agency',
  enterprise: 'Enterprise',
};

export const STATUS_NAMES: Readonly<Record<Status, string>> = {
  active: 'Active',
  past_due: 'Past due',
  read_only: 'Read-only',
  cancelled: 'Cancelled',
};

export const SOURCE_NAMES: Readonly<Record<Source, string>> = {
  paddle: 'Paddle',
  stripe: 'Stripe',
  apple: 'App Store',
  google: 'Google Play',
  invoice: 'Invoice, issued by Paddle',
  manual: 'Manual',
};

export const INTERVAL_NAMES: Readonly<Record<Interval, string>> = {
  month: 'Monthly',
  year: 'Yearly',
};

export const INVOICE_NAMES: Readonly<Record<InvoiceStatus, string>> = {
  paid: 'Paid',
  due: 'Due',
  failed: 'Payment failed',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export const CHANGE_NAMES: Readonly<Record<ChangeKind, string>> = {
  plan: 'Plan',
  period_end: 'Period ends',
  period_start: 'Period starts',
  status: 'Status',
  catalogue_version: 'Plans version',
  billing_interval: 'Billing interval',
  scheduled_plan: 'Plan from the next period',
  billing_account: 'Billing account',
};

export const METER_NAMES: Readonly<Record<MeterKind, string>> = {
  email: 'Emails',
  sms: 'SMS parts',
  whatsapp: 'WhatsApp messages',
  ai_request: 'Assistant drafts',
  storage_bytes: 'Storage',
};

export const CHANNEL_NAMES: Readonly<Record<HeldChannel, string>> = {
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};

/** A day as the console reads it: 14 Nov 2026. Days are the organisation's, as sent. */
export function day(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
}

export function whole(n: number): string {
  return numberFormat(LOCALE, {}).format(n);
}

/** sc-169217: the console's reader, in the demo's language. */
export function wholeIn(raw: string, locale: string = LOCALE): number | null {
  return readWhole(raw, moneyLanguage(locale));
}

export function changeValue(kind: ChangeKind, raw: string | null): string {
  if (raw == null) return 'None';
  switch (kind) {
    case 'plan':
    case 'scheduled_plan':
      return PLAN_NAMES[raw as PlanKey] ?? raw;
    case 'status':
      return STATUS_NAMES[raw as Status] ?? raw;
    case 'billing_interval':
      return INTERVAL_NAMES[raw as Interval] ?? raw;
    case 'period_end':
    case 'period_start':
      return day(raw);
    default:
      return raw;
  }
}

/** Never on Enterprise (sc-150569): not on it now, and no plan change in its history moved onto or off it. */
export function neverOnEnterprise(billing: SupportBilling): boolean {
  return (
    billing.plan !== 'enterprise' &&
    !billing.history.some(
      (one) => one.kind === 'plan' && (one.to === 'enterprise' || one.from === 'enterprise'),
    )
  );
}

/** A plan's limit for a meter kind, where it has one: SMS and WhatsApp have none, being paid in credits (sc-3928's catalogue, 0 included). */
export function limitOf(plan: PlanKey, kind: MeterKind): number | null {
  const limits = CATALOGUE[plan].limits;
  switch (kind) {
    case 'email':
      return numeric(limits.emails);
    case 'ai_request':
      return numeric(limits.assistant);
    case 'storage_bytes': {
      const gb = numeric(limits.storageGb);

      return gb == null ? null : gb * 1_000_000_000;
    }
    default:
      return null;
  }
}

function numeric(amount: number | 'unlimited'): number | null {
  return amount === 'unlimited' ? null : amount;
}

function amount(kind: MeterKind, n: number): string {
  if (kind !== 'storage_bytes') return whole(n);

  return `${numberFormat(LOCALE, { maximumFractionDigits: 1 }).format(n / 1_000_000_000)} GB`;
}

export function meterCell(plan: PlanKey, kind: MeterKind, n: number): string {
  const limit = limitOf(plan, kind);

  return limit == null ? amount(kind, n) : `${amount(kind, n)} of ${amount(kind, limit)}`;
}

/** Storage is a gauge (sc-3929): a past period shows the last measurement taken in it, and a period with none reads Not measured. */
export function lastCell(plan: PlanKey, row: MeterRow): string {
  return row.last == null ? 'Not measured' : meterCell(plan, row.kind, row.last);
}

export function invoiceTotal(total: number, currency: Currency): string {
  return money(total, currency, LOCALE);
}

export function signedCredits(n: number): string {
  const shown = whole(Math.abs(n));

  return n < 0 ? `−${shown}` : `+${shown}`;
}

export function creditsWord(n: number): string {
  return `${whole(n)} ${n === 1 ? 'credit' : 'credits'}`;
}

/** The ledger named as the customer reads it under Credits (sc-99054's lines). */
export function ledgerRows(entries: readonly LedgerEntry[]) {
  return ledgerLines(entries).map((line) => ({
    id: line.id,
    at: line.at,
    credits: line.credits,
    words: line.words('en', LOCALE),
  }));
}

export function heldCount(held: Held): string {
  return `${whole(held.count)} ${held.count === 1 ? 'message' : 'messages'}`;
}

/** Paddle's dashboard for one subscription; opened in a new tab, only on `paddle`. */
export function paddleLink(source: Source, subscriptionRef: string | null): string | null {
  if (source !== 'paddle' || subscriptionRef == null) return null;

  return `https://vendors.paddle.com/subscriptions-v2/${subscriptionRef}`;
}

export const SUPPORT_BILLING_WORDS = {
  console: 'Soirely Support',
  staff: 'Staff only · Ana Lima, billing support',
  title: 'Billing',
  notFound: 'Organisation not found',
  didNotLoad: (section: string) => `${section} did not load.`,
  loading: (section: string) => `Loading ${section.toLowerCase()}…`,
  tryAgain: 'Try again',
  openInPaddle: 'Open in Paddle',
  newTab: 'opens in a new tab',
  download: 'Download',
  creditsWord: CREDITS_WORDS.en.creditsWord,
  noLimitLine: 'SMS and WhatsApp have no plan limit: each is paid in credits.',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
  storageLine: 'Storage is the last measurement taken in each period.',
};

const NAMES: Record<SupportBillingState, string> = {
  filled: 'Enterprise on Paddle, every section filled',
  free: 'Free, manual, with a credit pack bought',
  empty: 'Every section empty, each in one line',
  sectionFailed: 'Usage did not load, with Try again; the rest show',
  notFound: 'Organisation not found, and nothing else',
  contractCancelled:
    'A card renewal cancelled for a contract: Cancelled, no Refund, beside Payment failed (sc-174735)',
};

export function supportBillingAt(
  state: string,
  at: { org?: string; lang?: string | null } = {},
): string {
  const org = at.org == null ? '' : `&org=${at.org}`;
  const lang = at.lang == null ? '' : `&lang=${at.lang}`;

  return `/demo/support/billing?state=${state}${org}${lang}`;
}

export const SUPPORT_BILLING_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Billing in the support console (sc-3952)',
    states: SUPPORT_BILLING_STATES.map((state) => ({
      to: supportBillingAt(state),
      name: NAMES[state],
    })),
  },
  {
    name: 'This organisation beside a long name (sc-205961)',
    states: [
      {
        to: supportBillingAt('filled', { org: COLLECTIVE.id }),
        name: 'A long name with spaces',
      },
      {
        to: supportBillingAt('filled', { org: COLLECTIVE.id, lang: 'fr' }),
        name: 'A long name with spaces, the card in French',
      },
      {
        to: supportBillingAt('filled', { org: OMOTOLA.id }),
        name: 'A long name without a space',
      },
      {
        to: supportBillingAt('filled', { org: OMOTOLA.id, lang: 'fr' }),
        name: 'A long name without a space, the card in French',
      },
    ],
  },
];
