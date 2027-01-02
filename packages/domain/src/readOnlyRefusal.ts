import { ApiError, type Membership, type OverdueInvoice } from '@soirely/api-client';

import { type EventPhase } from './eventStates.ts';
import { type Translate } from './eventWords.ts';
import { numberFormat } from './locales.ts';

/** The new work a read-only organisation refuses (sc-3937); the app makes only the first four. */
export type ReadOnlyMetAt =
  'makeLive' | 'createEvent' | 'guestNotLive' | 'import' | 'importPaste' | 'invite' | 'message';

/** sc-3930's refusal in its order: what happened, what is safe, the way past, and the one way back. */
export interface ReadOnlyRefusal {
  title: string;
  safe: string;
  back: string;
}

/** The way past: the provider's page on the web for billing.manage, a plain line in the app, and who can act for anyone else. */
export type ReadOnlyWayPast = 'pay' | 'inApp' | 'ask';

const SAFE: Record<ReadOnlyMetAt, string> = {
  makeLive: 'readOnly.safe.draft',
  createEvent: 'readOnly.safe.form',
  guestNotLive: 'readOnly.safe.form',
  import: 'readOnly.safe.import',
  importPaste: 'readOnly.safe.importPaste',
  invite: 'readOnly.safe.form',
  message: 'readOnly.safe.message',
};

const BACK: Record<ReadOnlyMetAt, string> = {
  makeLive: 'readOnly.back.draft',
  createEvent: 'readOnly.back.form',
  guestNotLive: 'readOnly.back.form',
  import: 'readOnly.back.import',
  importPaste: 'readOnly.back.import',
  invite: 'readOnly.back.invitation',
  message: 'readOnly.back.message',
};

/** The refusal for a `billing_read_only` problem met at `at`; null for any other error. */
export function readOnlyRefusalOf(
  error: unknown,
  at: ReadOnlyMetAt,
  t: Translate,
  organisation: string,
): ReadOnlyRefusal | null {
  if (!(error instanceof ApiError) || !error.is('billing_read_only')) return null;

  return { title: t('readOnly.title', { organisation }), safe: t(SAFE[at]), back: t(BACK[at]) };
}

export function readOnlyWayPastOf(
  billingManage: boolean,
  platform: 'web' | 'app',
): ReadOnlyWayPast {
  if (!billingManage) return 'ask';

  return platform === 'web' ? 'pay' : 'inApp';
}

/** The ways out of read-only once an Enterprise contract has ended with its invoice unpaid (sc-222725); `plans` is whether Solo and Agency are sold there. */
export interface ReadOnlyRecovery {
  plans: boolean;
}

/** Null for a failed renewal, which has no `overdueInvoice`, and for a contract still running, which is `invoiced`. */
export function readOnlyRecoveryOf(
  organisation: Pick<Membership, 'subscription' | 'overdueInvoice' | 'plansSold'>,
): ReadOnlyRecovery | null {
  const { subscription, overdueInvoice, plansSold } = organisation;

  return subscription.status === 'read_only' &&
    subscription.invoiced !== true &&
    overdueInvoice != null
    ? { plans: plansSold === true }
    : null;
}

interface Subscription {
  status: string;
  invoiced?: boolean;
  retryAt: string | null;
  readOnlyAt: string | null;
}

/** The house form, "Monday, Nov 30", in the organisation's zone. */
function dayOf(at: string, timeZone: string, dateLocale: string): string {
  return new Intl.DateTimeFormat(dateLocale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(at));
}

/** The organisation's day, as YYYY-MM-DD. */
function todayIn(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(now);
}

function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** sc-613's words for a contract's oldest overdue invoice: the amount owed, whole days since its due date in the organisation's zone, and the last day before read-only, each in CLDR's form for the reader. */
function contractOverdueWords(
  invoice: OverdueInvoice,
  organisation: { name: string; timezone: string },
  t: Translate,
  dateLocale: string,
  now: Date,
): string | null {
  const count = daysFrom(invoice.dueOn, todayIn(organisation.timezone, now));
  if (count < 1) return null;

  return t('readOnly.contractOverdue', {
    count,
    amount: numberFormat(dateLocale, {
      style: 'currency',
      currency: invoice.currency,
    }).format(invoice.owed / 100),
    readOnlyDate: new Intl.DateTimeFormat(dateLocale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${invoice.lastDay}T00:00:00Z`)),
    organisation: organisation.name,
  });
}

/** The shell's banner on every web page, for billing.read only; billing.manage also gets Update payment method, except on a contract paid by bank transfer (sc-613). Null when nothing is owed. */
export function billingBannerOf(
  subscription: Subscription,
  organisation: { name: string; timezone: string },
  billing: { read: boolean; manage: boolean },
  t: Translate,
  dateLocale: string,
  overdueInvoice: OverdueInvoice | null = null,
  now: Date = new Date(),
): { words: string; update: boolean } | null {
  if (!billing.read) return null;

  const update = billing.manage && subscription.invoiced !== true;

  if (subscription.status === 'read_only') return { words: t('readOnly.banner'), update };

  if (overdueInvoice != null) {
    const words = contractOverdueWords(overdueInvoice, organisation, t, dateLocale, now);

    return words == null ? null : { words, update: false };
  }

  if (subscription.status !== 'past_due' || subscription.invoiced === true) return null;

  const day = (at: string) => dayOf(at, organisation.timezone, dateLocale);
  const words = [
    t('readOnly.pastDue.failed'),
    subscription.retryAt == null
      ? null
      : t('readOnly.pastDue.retry', { retryDate: day(subscription.retryAt) }),
    subscription.readOnlyAt == null
      ? null
      : t('readOnly.pastDue.readOnlyFrom', {
          readOnlyDate: day(subscription.readOnlyAt),
          organisation: organisation.name,
        }),
  ]
    .filter((line) => line != null)
    .join(' ');

  return { words, update: billing.manage };
}

/** Running normally sits beside a live event's Live or Happening now while its organisation is read-only, for everyone who can see it. */
export function runsNormally(subscriptionStatus: string, phase: EventPhase): boolean {
  return subscriptionStatus === 'read_only' && (phase === 'live' || phase === 'happening_now');
}
