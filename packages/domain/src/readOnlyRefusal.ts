import { ApiError } from '@soirely/api-client';

import { type Translate } from './eventWords.ts';

/** The new work a read-only organisation refuses (sc-3937); the app makes only the first four. */
export type ReadOnlyMetAt =
  'makeLive' | 'createEvent' | 'guestNotLive' | 'import' | 'invite' | 'message';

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
  invite: 'readOnly.safe.form',
  message: 'readOnly.safe.message',
};

const BACK: Record<ReadOnlyMetAt, string> = {
  makeLive: 'readOnly.back.draft',
  createEvent: 'readOnly.back.form',
  guestNotLive: 'readOnly.back.form',
  import: 'readOnly.back.import',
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

interface Subscription {
  status: string;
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

/** The shell's banner on every web page, for billing.read only; billing.manage also gets Update payment method. Null when nothing is owed. */
export function billingBannerOf(
  subscription: Subscription,
  organisation: { name: string; timezone: string },
  billing: { read: boolean; manage: boolean },
  t: Translate,
  dateLocale: string,
): { words: string; update: boolean } | null {
  if (!billing.read) return null;

  if (subscription.status === 'read_only')
    return { words: t('readOnly.banner'), update: billing.manage };

  if (subscription.status !== 'past_due') return null;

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

/** Running normally sits beside a live event's status while its organisation is read-only, for everyone who can see it. */
export function runsNormally(subscriptionStatus: string, eventStatus: string): boolean {
  return subscriptionStatus === 'read_only' && eventStatus === 'live';
}
