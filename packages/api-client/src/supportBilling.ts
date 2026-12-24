import type { Plan, SubscriptionStatus } from './client.ts';
import { type CreditLine, creditLinesOf } from './planAndBilling.ts';
import { type SupportNotice, asSupportNotice } from './supportCancellations.ts';
import { type InvoiceStatus, invoiceStatusOf } from './taxAndInvoices.ts';

/** sc-3952: an organisation's billing as support sees it, one read per card (SupportBillingController). */
export type SupportBillingCard =
  'subscription' | 'account' | 'rail' | 'invoices' | 'usage' | 'credits' | 'held';

export type SubscriptionSourceName =
  'paddle' | 'stripe' | 'apple' | 'google' | 'invoice' | 'manual';
export type SubscriptionChangeKind =
  | 'plan'
  | 'period_end'
  | 'period_start'
  | 'status'
  | 'catalogue_version'
  | 'billing_interval'
  | 'scheduled_plan'
  | 'billing_account';
export type MeterKind = 'email' | 'sms' | 'whatsapp' | 'ai_request' | 'storage_bytes';
export type HeldChannel = 'sms' | 'whatsapp';

export interface SupportSubscriptionChange {
  id: string;
  at: string;
  kind: SubscriptionChangeKind;
  from: string | null;
  to: string | null;
  /** Only a change staff made carries its agent and reason. */
  agent: { name: string; reason: string } | null;
}

export interface SupportSubscription {
  plan: Plan;
  status: SubscriptionStatus;
  plansVersion: { name: string; effectiveFrom: string };
  interval: 'month' | 'year' | null;
  periodStart: string;
  periodEnd: string | null;
  source: SubscriptionSourceName;
  timeZone: string;
  history: SupportSubscriptionChange[];
  trial: SupportTrial;
}

/** sc-147457: where the organisation stands on its one Enterprise trial; the days are the catalogue's. */
export interface SupportTrial {
  state: 'never' | 'on' | 'had' | 'paid';
  endsAt: string | null;
  extendedDays: number;
  canExtend: boolean;
  days: number;
  extensionDays: number;
}

/** A trial started or extended (StaffTrialController). */
export interface SupportTrialAnswer {
  startedAt: string;
  endsAt: string;
  extendedDays: number;
}

export interface SupportBillingAccount {
  currency: string;
  contactEmail: string;
  organisations: { id: string; name: string }[];
}

export interface SupportPaymentRail {
  source: SubscriptionSourceName;
  customerRef: string | null;
  subscriptionRef: string | null;
  /** Only a Paddle subscription opens in Paddle's dashboard. */
  paddleUrl: string | null;
}

export type SupportRefundStatus =
  'awaiting' | 'requested' | 'refunded' | 'rejected' | 'declined' | 'withdrawn' | 'unmade';

export interface SupportInvoice {
  id: string;
  number: string;
  issuedAt: string;
  total: { amount: number; currency: string };
  status: InvoiceStatus | null;
  /** In the currency's minor unit: what Paddle has refunded of it, by its webhook (sc-147456). */
  refunded: number;
  /** The refund in flight, or the last one Paddle rejected or never made; null when neither. */
  refund: { id: string; status: SupportRefundStatus; amount: number } | null;
  /** The open cancellation this payment is on, which a refund says it is for or not (sc-202823). */
  cancellationId: string | null;
  notice: SupportNotice | null;
}

/** A refund above USD 100, waiting for a second agent; `mine` when the signed-in agent asked it. */
export interface SupportRefundRequest {
  id: string;
  invoiceId: string;
  number: string;
  amount: number;
  currency: string;
  /** Null for US dollars. */
  usdCents: number | null;
  rateDay: string | null;
  askedBy: string;
  askedAt: string;
  reason: string;
  mine: boolean;
}

export interface SupportRefunded {
  id: string;
  status: SupportRefundStatus;
  amount: number;
  currency: string;
  number: string;
  /** Kept and asked of Paddle, and Paddle's answer lost: it shows Refund requested until Soirely has checked with Paddle (sc-166197). */
  unheard: boolean;
}

export interface SupportMeterRow {
  kind: MeterKind;
  now: number;
  nowLimit: number | null;
  /** Null only for storage when no measurement was taken in the last period. */
  last: number | null;
  lastLimit: number | null;
}

export interface SupportUsage {
  timeZone: string;
  current: { start: string; end: string };
  last: { start: string; end: string };
  kinds: SupportMeterRow[];
}

/** The use line a credit back corrects (sc-147455): one channel's sends on one day, in the organisation's time zone. */
export interface SupportCreditLineFacts {
  channel: HeldChannel;
  date: string;
  units: number;
}

/** A ledger line as support sees it: a WhatsApp or SMS use line says what is left to credit back, and a credit back names its line. */
export type SupportCreditLine = CreditLine & {
  creditBack: { used: number; returned: number; left: number } | null;
  corrects: SupportCreditLineFacts | null;
};

export type SupportCorrectionKind = 'grant' | 'credit_back';

/** A grant or credit back above the catalogue's amount, waiting for a second agent; `mine` when the signed-in agent asked it. */
export interface SupportCreditRequest {
  id: string;
  kind: SupportCorrectionKind;
  credits: number;
  line: SupportCreditLineFacts | null;
  askedBy: string;
  askedAt: string;
  reason: string;
  mine: boolean;
}

export interface SupportCredits {
  balance: number;
  timeZone: string;
  /** Above this a correction waits for a second agent; null when the catalogue in force names none, and every one waits. */
  approvalAbove: number | null;
  lines: SupportCreditLine[];
  awaiting: SupportCreditRequest[];
}

export type SupportCorrectionStatus = 'applied' | 'awaiting' | 'declined' | 'withdrawn';

export interface SupportCorrected {
  id: string;
  status: SupportCorrectionStatus;
  credits: number;
  balance: number;
}

export interface SupportHeld {
  eventId: string;
  event: string;
  channel: HeldChannel;
  count: number;
}

const record = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const count = (value: unknown): number | null => (typeof value === 'number' ? value : null);

function oneOf<T extends string>(choices: readonly T[], value: unknown): T | null {
  return choices.find((one) => one === value) ?? null;
}

function shapeError(card: SupportBillingCard | 'organisation'): Error {
  return new Error(
    `The API answered support billing's ${card} in a shape this client does not know. Check SupportBillingController in services/api.`,
  );
}

const PLANS: readonly Plan[] = ['free', 'enterprise'];
const STATUSES: readonly SubscriptionStatus[] = ['active', 'past_due', 'read_only', 'cancelled'];
const SOURCES: readonly SubscriptionSourceName[] = [
  'paddle',
  'stripe',
  'apple',
  'google',
  'invoice',
  'manual',
];
const CHANGES: readonly SubscriptionChangeKind[] = [
  'plan',
  'period_end',
  'period_start',
  'status',
  'catalogue_version',
  'billing_interval',
  'scheduled_plan',
  'billing_account',
];
const TRIAL_STATES: readonly SupportTrial['state'][] = ['never', 'on', 'had', 'paid'];

function asSupportTrial(raw: unknown): SupportTrial {
  const body = record(raw);
  const state = oneOf(TRIAL_STATES, body.state);
  const days = count(body.days);
  const extensionDays = count(body.extensionDays);
  if (state == null || days == null || extensionDays == null) throw shapeError('subscription');

  return {
    state,
    endsAt: text(body.endsAt),
    extendedDays: count(body.extendedDays) ?? 0,
    canExtend: body.canExtend === true,
    days,
    extensionDays,
  };
}

export function asSupportTrialAnswer(raw: unknown): SupportTrialAnswer {
  const body = record(raw);
  const startedAt = text(body.startedAt);
  const endsAt = text(body.endsAt);
  if (startedAt == null || endsAt == null) throw shapeError('subscription');

  return { startedAt, endsAt, extendedDays: count(body.extendedDays) ?? 0 };
}

const METERS: readonly MeterKind[] = ['email', 'sms', 'whatsapp', 'ai_request', 'storage_bytes'];
const CHANNELS: readonly HeldChannel[] = ['sms', 'whatsapp'];

/** The page's first read: the organisation it is about, and the staff member reading it for the header. */
export interface SupportBillingOrganisation {
  organisation: { id: string; name: string };
  staff: string;
}

export function asSupportOrganisation(raw: unknown): SupportBillingOrganisation {
  const body = record(raw);
  const organisation = record(body.organisation);
  const id = text(organisation.id);
  if (id == null) throw shapeError('organisation');

  return {
    organisation: { id, name: text(organisation.name) ?? '' },
    staff: text(body.staff) ?? '',
  };
}

export function asSupportSubscription(raw: unknown): SupportSubscription {
  const body = record(raw);
  const plan = oneOf(PLANS, body.plan);
  const status = oneOf(STATUSES, body.status);
  const source = oneOf(SOURCES, body.source);
  const periodStart = text(body.periodStart);
  const version = record(body.plansVersion);
  if (plan == null || status == null || source == null || periodStart == null)
    throw shapeError('subscription');

  return {
    plan,
    status,
    plansVersion: {
      name: text(version.name) ?? '',
      effectiveFrom: text(version.effectiveFrom) ?? '',
    },
    interval: oneOf(['month', 'year'] as const, body.interval),
    periodStart,
    periodEnd: text(body.periodEnd),
    source,
    timeZone: text(body.timeZone) ?? 'UTC',
    history: list(body.history).flatMap((change): SupportSubscriptionChange[] => {
      const kind = oneOf(CHANGES, change.kind);
      const id = text(change.id);
      const at = text(change.at);
      if (kind == null || id == null || at == null) return [];
      const agent = record(change.agent);
      const name = text(agent.name);

      return [
        {
          id,
          at,
          kind,
          from: text(change.from),
          to: text(change.to),
          agent: name == null ? null : { name, reason: text(agent.reason) ?? '' },
        },
      ];
    }),
    trial: asSupportTrial(body.trial),
  };
}

export function asSupportBillingAccount(raw: unknown): SupportBillingAccount {
  const body = record(raw);
  const currency = text(body.currency);
  if (currency == null) throw shapeError('account');

  return {
    currency,
    contactEmail: text(body.contactEmail) ?? '',
    organisations: list(body.organisations).flatMap((one) => {
      const id = text(one.id);

      return id == null ? [] : [{ id, name: text(one.name) ?? '' }];
    }),
  };
}

export function asSupportPaymentRail(raw: unknown): SupportPaymentRail {
  const body = record(raw);
  const source = oneOf(SOURCES, body.source);
  if (source == null) throw shapeError('rail');

  return {
    source,
    customerRef: text(body.customerRef),
    subscriptionRef: text(body.subscriptionRef),
    paddleUrl: text(body.paddleUrl),
  };
}

/** Every invoice, newest first, with the zone its dates are read in. */
export interface SupportInvoices {
  timeZone: string;
  invoices: SupportInvoice[];
  /** Per currency listed, the most a refund is asked of Paddle at once; null when every one in it waits. */
  refundAtOnceUpTo: { currency: string; amount: number | null }[];
  /** The catalogue's line in US cents; null when it names none. */
  refundApprovalAboveUsd: number | null;
  refundRateDay: string | null;
  awaitingRefunds: SupportRefundRequest[];
}

const REFUND_STATUSES: readonly SupportRefundStatus[] = [
  'awaiting',
  'requested',
  'refunded',
  'rejected',
  'declined',
  'withdrawn',
  'unmade',
];

function refundOf(raw: unknown): SupportInvoice['refund'] {
  const refund = record(raw);
  const id = text(refund.id);
  const status = oneOf(REFUND_STATUSES, refund.status);
  const amount = count(refund.amount);

  return id == null || status == null || amount == null ? null : { id, status, amount };
}

export function asSupportInvoices(raw: unknown): SupportInvoices {
  const body = record(raw);
  const timeZone = text(body.timeZone);
  if (!Array.isArray(body.invoices) || timeZone == null) throw shapeError('invoices');

  const invoices = list(body.invoices).flatMap((invoice): SupportInvoice[] => {
    const id = text(invoice.id);
    const total = record(invoice.total);
    const amount = count(total.amount);
    const currency = text(total.currency);
    if (id == null || amount == null || currency == null) return [];

    return [
      {
        id,
        number: text(invoice.number) ?? '',
        issuedAt: text(invoice.issuedAt) ?? '',
        total: { amount, currency },
        status: invoiceStatusOf(invoice.status),
        refunded: count(invoice.refunded) ?? 0,
        refund: refundOf(invoice.refund),
        cancellationId: text(invoice.cancellationId),
        notice: asSupportNotice(invoice.notice),
      },
    ];
  });

  return {
    timeZone,
    invoices,
    refundAtOnceUpTo: list(body.refundAtOnceUpTo).flatMap((one) => {
      const currency = text(one.currency);

      return currency == null ? [] : [{ currency, amount: count(one.amount) }];
    }),
    refundApprovalAboveUsd: count(body.refundApprovalAboveUsd),
    refundRateDay: text(body.refundRateDay),
    awaitingRefunds: list(body.awaitingRefunds).flatMap((one): SupportRefundRequest[] => {
      const id = text(one.id);
      const invoiceId = text(one.invoiceId);
      const amount = count(one.amount);
      const currency = text(one.currency);
      if (id == null || invoiceId == null || amount == null || currency == null) return [];

      return [
        {
          id,
          invoiceId,
          number: text(one.number) ?? '',
          amount,
          currency,
          usdCents: count(one.usdCents),
          rateDay: text(one.rateDay),
          askedBy: text(one.askedBy) ?? '',
          askedAt: text(one.askedAt) ?? '',
          reason: text(one.reason) ?? '',
          mine: one.mine === true,
        },
      ];
    }),
  };
}

export function asSupportRefunded(raw: unknown): SupportRefunded {
  const body = record(raw);
  const id = text(body.id);
  const status = oneOf(REFUND_STATUSES, body.status);
  const amount = count(body.amount);
  const currency = text(body.currency);
  if (id == null || status == null || amount == null || currency == null)
    throw shapeError('invoices');

  return {
    id,
    status,
    amount,
    currency,
    number: text(body.number) ?? '',
    unheard: body.unheard === true,
  };
}

function periodOf(raw: unknown): { start: string; end: string } | null {
  const period = record(raw);
  const start = text(period.start);
  const end = text(period.end);

  return start == null || end == null ? null : { start, end };
}

export function asSupportUsage(raw: unknown): SupportUsage {
  const body = record(raw);
  const current = periodOf(body.current);
  const last = periodOf(body.last);
  if (current == null || last == null || !Array.isArray(body.kinds)) throw shapeError('usage');

  return {
    timeZone: text(body.timeZone) ?? 'UTC',
    current,
    last,
    kinds: list(body.kinds).flatMap((row): SupportMeterRow[] => {
      const kind = oneOf(METERS, row.kind);

      return kind == null
        ? []
        : [
            {
              kind,
              now: count(row.now) ?? 0,
              nowLimit: count(row.nowLimit),
              last: count(row.last),
              lastLimit: count(row.lastLimit),
            },
          ];
    }),
  };
}

function lineFactsOf(raw: unknown): SupportCreditLineFacts | null {
  const facts = record(raw);
  const channel = oneOf(CHANNELS, facts.channel);
  const date = text(facts.date);

  return channel == null || date == null ? null : { channel, date, units: count(facts.units) ?? 0 };
}

export function asSupportCredits(raw: unknown): SupportCredits {
  const body = record(raw);
  const balance = count(body.balance);
  if (balance == null || !Array.isArray(body.lines)) throw shapeError('credits');
  const extras = new Map(list(body.lines).map((line) => [text(line.key) ?? '', line]));

  return {
    balance,
    timeZone: text(body.timeZone) ?? 'UTC',
    approvalAbove: count(body.approvalAbove),
    lines: creditLinesOf(body.lines).map((line): SupportCreditLine => {
      const extra = extras.get(line.key) ?? {};
      const back = record(extra.creditBack);
      const used = count(back.used);
      const left = count(back.left);

      return {
        ...line,
        creditBack:
          used == null || left == null ? null : { used, returned: count(back.returned) ?? 0, left },
        corrects: lineFactsOf(extra.corrects),
      };
    }),
    awaiting: list(body.awaiting).flatMap((one): SupportCreditRequest[] => {
      const id = text(one.id);
      const kind = oneOf(CORRECTIONS, one.kind);
      const credits = count(one.credits);

      return id == null || kind == null || credits == null
        ? []
        : [
            {
              id,
              kind,
              credits,
              line: lineFactsOf(one.line),
              askedBy: text(one.askedBy) ?? '',
              askedAt: text(one.askedAt) ?? '',
              reason: text(one.reason) ?? '',
              mine: one.mine === true,
            },
          ];
    }),
  };
}

const CORRECTIONS: readonly SupportCorrectionKind[] = ['grant', 'credit_back'];
const CORRECTED: readonly SupportCorrectionStatus[] = [
  'applied',
  'awaiting',
  'declined',
  'withdrawn',
];

export function asSupportCorrected(raw: unknown): SupportCorrected {
  const body = record(raw);
  const id = text(body.id);
  const status = oneOf(CORRECTED, body.status);
  const credits = count(body.credits);
  const balance = count(body.balance);
  if (id == null || status == null || credits == null || balance == null)
    throw shapeError('credits');

  return { id, status, credits, balance };
}

export function asSupportHeld(raw: unknown): SupportHeld[] {
  const body = record(raw);
  if (!Array.isArray(body.held)) throw shapeError('held');

  return list(body.held).flatMap((held): SupportHeld[] => {
    const channel = oneOf(CHANNELS, held.channel);
    const eventId = text(held.eventId);

    return channel == null || eventId == null
      ? []
      : [{ eventId, event: text(held.event) ?? '', channel, count: count(held.count) ?? 0 }];
  });
}

/** sc-147458: one published plans version as the Change plans version dialog lists it, newest first. */
export interface SupportPlansVersion {
  name: string;
  publishedAt: string;
  inForce: boolean;
  /** The version this subscription is on. */
  on: boolean;
}

export function asSupportPlansVersions(raw: unknown): SupportPlansVersion[] {
  return list(record(raw).versions).flatMap((version): SupportPlansVersion[] => {
    const name = text(version.name);
    const publishedAt = text(version.publishedAt);
    if (name == null || publishedAt == null) return [];

    return [{ name, publishedAt, inForce: version.inForce === true, on: version.on === true }];
  });
}
