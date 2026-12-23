import { formatLongDate, numberFormat } from '@soirely/domain';
import { CREDITS_WORDS, count, signed } from './credits.ts';
import { yourPlanLink } from './planBillingA.ts';
import type { DemoLink } from './settings.ts';

export const BILLING_STATES = [
  'none',
  'packs',
  'packs_rates',
  'checkout_open',
  'buying',
  'buying_two',
  'buying_reload',
  'bought',
  'slow',
  'slow_one',
  'not_added',
  'confirming_plan',
  'plan_slow',
  'plan_confirmed',
  'update_open',
  'card_updated',
  'card_brandless',
  'card_wallet',
  'card_other',
  'refused',
  'offline_wait',
  'few',
  'reversed',
  'restored',
  'empty',
  'loading',
  'credits_failed',
  'reread_fails',
  'compare',
  'talk_sent',
  'talk_repeat',
  'price_off',
  'self_serve',
  'upgrade_preview',
  'upgrade_checkout',
  'on_enterprise',
  'compare_enterprise',
  'downgrade_ask',
  'cancel_ask',
  'yearly_ask',
  'yearly_refused',
  'yearly',
  'scheduled',
  'downgraded',
  'compare_yearly',
  'buy_checkout',
  'buy_confirming',
  'on_solo',
  'on_solo_yearly',
  'compare_solo',
  'compare_solo_before_move',
  'compare_elsewhere',
  'compare_lookup',
  'compare_lookup_failed',
  'buy_elsewhere',
  'on_agency',
  'on_agency_yearly',
  'compare_agency',
  'compare_agency_before_move',
  'move_up_ask',
  'move_up_refused',
  'move_up_changed',
  'move_up_unconfirmed',
  'move_up_late',
  'moved_up',
  'compare_solo_renewing',
  'move_down_ask',
  'move_down_late',
  'move_scheduled',
  'move_scheduled_renewing',
  'keep_late',
  'compare_agency_renewing',
  'compare_agency_renewing_yearly',
  'plan_renewing',
  'plan_renewing_yearly',
  'cancel_late',
  'free_downgrade_late',
  'moved_down',
  'free_cancel_solo',
  'free_cancel_solo_yearly',
  'free_cancel_agency',
  'free_cancel_agency_yearly',
  'free_downgrade_solo',
  'free_downgrade_solo_yearly',
  'free_downgrade_agency',
  'free_downgrade_agency_yearly',
  'free_scheduled_solo',
  'free_scheduled_solo_yearly',
  'free_scheduled_agency',
  'free_scheduled_agency_yearly',
  'free_cancel_enterprise',
  'free_cancel_enterprise_yearly',
  'free_downgrade_enterprise',
  'free_downgrade_enterprise_yearly',
  'free_scheduled_enterprise',
  'free_scheduled_enterprise_yearly',
] as const;

export type BillingState = (typeof BILLING_STATES)[number];

export function billingStateOf(raw: string | null): BillingState {
  return BILLING_STATES.find((state) => state === raw) ?? 'none';
}

export type Currency = 'USD' | 'EUR' | 'GBP';

export function currencyOf(raw: string | null): Currency {
  return raw === 'EUR' || raw === 'GBP' ? raw : 'USD';
}

export interface Pack {
  credits: number;
  price: Readonly<Record<Currency, number>>;
}

/** sc-3928's catalogue, as sc-3932 quotes it: the EUR and GBP prices include VAT for consumers. */
export const PACKS: readonly Pack[] = [
  { credits: 1000, price: { USD: 10, EUR: 11, GBP: 9 } },
  { credits: 5000, price: { USD: 45, EUR: 50, GBP: 40 } },
  { credits: 20000, price: { USD: 160, EUR: 180, GBP: 145 } },
];

export function money(amount: number, currency: Currency, locale: string): string {
  return numberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

/** A wait turns into the 2-minute line 2 minutes after its payment, however often the tab was reloaded since. */
export const WAIT_MS = 120_000;

export type WaitLook = 'waiting' | 'slow';

export function waitLook(paidAt: number, now: number): WaitLook {
  return now - paidAt >= WAIT_MS ? 'slow' : 'waiting';
}

export function slowIn(paidAt: number, now: number): number {
  return Math.max(0, paidAt + WAIT_MS - now);
}

export type Method =
  | { kind: 'card'; brand: string; last4: string; month: number; year: number }
  | { kind: 'paypal' | 'apple_pay' | 'google_pay' }
  | { kind: 'other' };

const BRANDS: Readonly<Record<string, { name: string; mark: string }>> = {
  visa: { name: 'Visa', mark: 'VISA' },
  mastercard: { name: 'Mastercard', mark: 'MC' },
  amex: { name: 'American Express', mark: 'AMEX' },
};

const WALLETS: Readonly<Record<'paypal' | 'apple_pay' | 'google_pay', string>> = {
  paypal: 'PayPal',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
};

export function expiry(month: number, year: number): string {
  return `${String(month).padStart(2, '0')}/${year}`;
}

/** What the card shows of the method: only what the provider returns, and nothing for a method it names no way to show. */
export function methodLine(method: Method, lang: 'en' | 'fr' = 'en'): string | null {
  if (method.kind === 'other') return null;
  if (method.kind !== 'card') return WALLETS[method.kind];
  const brand = BRANDS[method.brand]?.name;
  const date = expiry(method.month, method.year);
  if (lang === 'fr') return `${brand ?? 'Carte'} se terminant par ${method.last4} · Expire ${date}`;

  return `${brand ?? 'Card'} ending ${method.last4} · Expires ${date}`;
}

export type MethodShape = { kind: 'brand'; mark: string } | { kind: 'card' } | { kind: 'wallet' };

export function methodShape(method: Method): MethodShape | null {
  if (method.kind === 'other') return null;
  if (method.kind !== 'card') return { kind: 'wallet' };
  const brand = BRANDS[method.brand];

  return brand == null ? { kind: 'card' } : { kind: 'brand', mark: brand.mark };
}

export const SAMPLE_CARD = {
  kind: 'card',
  brand: 'visa',
  last4: '4242',
  month: 8,
  year: 2028,
} as const;
export const UPDATED_CARD: Method = {
  kind: 'card',
  brand: 'visa',
  last4: '5556',
  month: 3,
  year: 2030,
};

export function methodFor(state: BillingState): Method {
  if (state === 'card_updated') return UPDATED_CARD;
  if (state === 'card_brandless') return { ...SAMPLE_CARD, brand: 'unknown' };
  if (state === 'card_wallet') return { kind: 'paypal' };
  if (state === 'card_other') return { kind: 'other' };

  return SAMPLE_CARD;
}

export function buyingLine(credits: number, locale: string): string {
  return `Buying ${count(credits, locale)} ${credits === 1 ? 'credit' : 'credits'}…`;
}

export function creditsWord(n: number, locale: string): string {
  return `${count(n, locale)} ${n === 1 ? 'credit' : 'credits'}`;
}

export function boughtSaid(credits: number, balance: number, locale: string): string {
  return `${CREDITS_WORDS.en.bought} ${signed(credits, locale)}. ${creditsWord(balance, locale)}.`;
}

/** The board's English; the developer gives each its key in the four locales. */
export const BILLING_WORDS = {
  refreshing: 'Refreshing…',
  enterprise: 'Enterprise',
  confirming: 'Confirming your payment…',
  slow: 'Your payment is being confirmed.',
  slowEmail: 'We’ll email you once it is confirmed.',
  packsNote:
    'Bought credits never expire. Included credits are used first and do not carry over when they renew each month. When credits run out, WhatsApp and SMS messages wait. Emails are still sent, and events keep running normally.',
  notAdded: 'Credits not added. Nothing was charged.',
  refused: 'Nothing was changed. Your role does not include the permission this needs.',
  checkoutTitle: 'Paddle’s hosted checkout, not ours',
  pageTitle: 'Paddle’s hosted page, not ours',
  close: 'Close',
  standInLine: 'Nothing in here is designed. Soirely passes only:',
  sandbox: 'Sandbox only: at launch the checkout sells credit packs alone.',
} as const;

export const billingAt = (state: BillingState) => `/demo/settings/plan-and-billing?state=${state}`;

/** sc-191451's midnight case: the viewer in Auckland, the period ending 11:15 UTC, so the move and its cutoff fall either side of midnight there. */
const AUCKLAND = '&zone=Pacific/Auckland&renewal=11:15';

const at = (state: BillingState, name: string, more = ''): DemoLink => ({
  to: `${billingAt(state)}${more}`,
  name,
});

/** sc-191502's other two readers of the same instant: London, and a browser that gives no zone (UTC). */
const LONDON = '&zone=Europe/London&renewal=11:15';
const NO_ZONE = '&zone=none&renewal=11:15';

export const BILLING_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Buying credits',
    states: [
      at('none', 'At rest: Add credits closed'),
      at('packs', 'The packs open'),
      at('packs', 'The packs in euros', '&currency=EUR'),
      at('packs', 'The packs in pounds', '&currency=GBP'),
      at('checkout_open', 'Paddle’s checkout open on 1,000 credits'),
      at('buying', 'Buying 1,000 credits…'),
      at('buying_two', 'Two purchases waiting in one tab'),
      at('buying_reload', 'Reloaded 1 minute 30 seconds after paying'),
      at('bought', 'Bought: the balance and the ledger'),
      at('slow', 'After 2 minutes: being confirmed'),
      at('slow_one', 'Two waiting, one past 2 minutes'),
      at('not_added', 'Credits not added'),
      at('offline_wait', 'Offline while buying'),
      at('refused', 'Refused: the role changed'),
      at('none', 'An Administrator: no Add credits, no Update', '&as=julien'),
    ],
  },
  {
    name: 'Changing plan (sandbox)',
    states: [
      at('confirming_plan', 'Confirming your payment…'),
      at('plan_slow', 'After 2 minutes: being confirmed'),
      at('plan_confirmed', 'Enterprise, confirmed'),
    ],
  },
  {
    name: 'Payment method',
    states: [
      at('update_open', 'Paddle’s page for a new card open'),
      at('card_updated', 'A new card saved'),
      at('card_brandless', 'A card with no brand'),
      at('card_wallet', 'PayPal'),
      at('card_other', 'A method Paddle names no way to show'),
    ],
  },
];

/** Compare plans (sc-3935): at launch, Free, Solo, Agency and Enterprise sold by contract (sc-181851); then the test catalogue's self-serve Enterprise. */
export const COMPARE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'At launch: on Free, Enterprise by contract',
    states: [
      at('compare', 'Compare plans, from Change plan'),
      at('compare', 'Compare plans in French', '&lang=fr'),
      at('compare', 'Compare plans in euros', '&currency=EUR'),
      at('talk_sent', 'Talk to us sent'),
      at('talk_repeat', 'Talk to us again within 24 hours'),
      at('price_off', 'The price line off'),
      at('none', 'A Member: no Change plan', '&as=ana'),
    ],
  },
  {
    name: 'Self-serve Enterprise (test catalogue)',
    states: [
      at('self_serve', 'Compare plans with Upgrade'),
      at('upgrade_preview', 'Upgrade: the amount due today'),
      at('upgrade_checkout', 'Paddle’s checkout for Enterprise'),
      at('confirming_plan', 'Confirming your payment… (sc-3933)'),
      at('plan_confirmed', 'Enterprise, confirmed (sc-3933)'),
      at('on_enterprise', 'On Enterprise: Switch to yearly, Cancel plan'),
      at('yearly_ask', 'Switch to yearly?'),
      at('yearly_refused', 'Switch to yearly: the provider refuses the charge'),
      at('yearly', 'On Enterprise, yearly'),
      at('compare_enterprise', 'Compare plans on Enterprise, with Downgrade'),
      at('downgrade_ask', 'Downgrade to Free?'),
      at('cancel_ask', 'Cancel Enterprise?'),
      at('scheduled', 'Moving to Free on Wednesday, Dec 2, 2026'),
      at('downgraded', 'On Free after the downgrade: nothing deleted'),
    ],
  },
  {
    name: 'Solo and Agency, bought self-serve (sc-181851)',
    states: [
      at('compare', 'Compare plans: four plans, Buy on Solo and Agency, monthly'),
      at('compare_yearly', 'Compare plans, yearly'),
      at('compare', 'Compare plans in French', '&lang=fr'),
      at('compare_yearly', 'Compare plans in pounds, yearly', '&currency=GBP'),
      at('buy_checkout', 'Paddle’s checkout for Solo, monthly'),
      at('buy_confirming', 'Confirming your payment for Solo…'),
      at('on_solo', 'On Solo: its price and next renewal date'),
      at(
        'compare_solo_before_move',
        'Compare plans on Solo: Agency not offered here yet, Downgrade to Free',
      ),
      at(
        'compare_agency_before_move',
        'Compare plans on Agency: Solo not offered here yet, Downgrade to Free',
      ),
    ],
  },
  {
    name: 'Moving between Solo and Agency (sc-181853)',
    states: [
      at('compare_solo', 'Compare plans on Solo: Move to Agency…'),
      at('move_up_ask', 'Move to Agency?: today’s total with sales tax, then the next payment'),
      at('move_up_ask', 'Move to Agency? in pounds, VAT included', '&currency=GBP'),
      at('move_up_refused', 'Move to Agency?: the provider refuses the charge'),
      at('move_up_changed', 'Move to Agency?: the fresh preview changed the terms, confirm again'),
      at('move_up_unconfirmed', 'Move to Agency?: today’s charge could not be confirmed'),
      at('move_up_late', 'Move to Agency?: confirmed after the renewal cutoff started'),
      at('moved_up', 'On Agency at once, the renewal date unchanged'),
      at(
        'compare_solo_renewing',
        'Compare plans on Solo during the renewal: no Move to Agency…, no Downgrade… on Free',
      ),
      at('on_agency', 'On Agency: Switch to yearly, Cancel plan'),
      at('compare_agency', 'Compare plans on Agency: Downgrade… on Solo and Free'),
      at(
        'compare_agency_renewing',
        'Compare plans on Agency during the renewal: no Downgrade… on Solo or Free',
      ),
      at('move_down_ask', 'Downgrade to Solo?: the date, the cutoff and what changes'),
      at('move_down_late', 'Downgrade to Solo?: confirmed after the renewal cutoff started'),
      at('move_scheduled', 'Moving to Solo, with Keep Agency until the cutoff'),
      at('move_scheduled', 'Moving to Solo, as an Admin: no Keep Agency', '&as=julien'),
      at('move_scheduled_renewing', 'Moving to Solo during the renewal: no Keep Agency'),
      at(
        'move_scheduled_renewing',
        'Moving to Solo during the renewal, as an Admin: the line only',
        '&as=julien',
      ),
      at('keep_late', 'Keep Agency pressed after the renewal cutoff started'),
      at(
        'move_up_ask',
        'Move to Agency?, read in Auckland, the period ending 11:15 UTC: next payment 14 December',
        AUCKLAND,
      ),
      at(
        'move_up_changed',
        'Move to Agency?, terms changed, read in Auckland: the dates in the viewer’s zone',
        AUCKLAND,
      ),
      at(
        'move_down_ask',
        'Downgrade to Solo?, read in Auckland: moves 14 December, cutoff 13 December 23:45',
        AUCKLAND,
      ),
      at('move_down_late', 'Downgrade to Solo? too late, read in Auckland', AUCKLAND),
      at('move_scheduled', 'Moving to Solo, read in Auckland: two dates, two days', AUCKLAND),
      at(
        'move_scheduled',
        'Moving to Solo, read in Auckland, as an Admin',
        `${AUCKLAND}&as=julien`,
      ),
      at(
        'move_scheduled_renewing',
        'Moving to Solo during the renewal, read in Auckland',
        AUCKLAND,
      ),
      at('keep_late', 'Keep Agency pressed late, read in Auckland', AUCKLAND),
      at(
        'move_scheduled',
        'Moving to Solo, read in New York, the period ending 02:00 UTC: 12 December',
        '&zone=America/New_York&renewal=02:00',
      ),
      at('move_scheduled', 'Moving to Solo, the browser gives no zone: dated in UTC', '&zone=none'),
      at('plan_renewing', 'Your plan during the renewal, monthly: no Cancel plan…'),
      at('plan_renewing_yearly', 'Your plan during the renewal, yearly: no Cancel plan…'),
      at(
        'compare_agency_renewing_yearly',
        'Compare plans on Agency yearly during the renewal: no Downgrade… on Free',
      ),
      at('cancel_late', 'Cancel Agency?: confirmed after the renewal cutoff started'),
      at('free_downgrade_late', 'Downgrade to Free?: confirmed after the renewal cutoff started'),
      at('moved_down', 'On Solo after the move: nothing deleted'),
    ],
  },
  {
    name: 'A move to Free from a paid plan shows its year, read on 18 Dec 2026 (sc-193875)',
    states: [
      at('free_cancel_solo', 'Cancel Solo?, monthly: 31 December 2026, with its weekday'),
      at('free_cancel_solo_yearly', 'Cancel Solo?, yearly: 19 December 2027, with its weekday'),
      at('free_cancel_agency', 'Cancel Agency?, monthly: 31 December 2026, with its weekday'),
      at('free_cancel_agency_yearly', 'Cancel Agency?, yearly: 19 December 2027, with its weekday'),
      at(
        'free_downgrade_solo',
        'Downgrade to Free? from Compare plans on Solo, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_downgrade_solo_yearly',
        'Downgrade to Free? from Compare plans on Solo, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_downgrade_agency',
        'Downgrade to Free? from Compare plans on Agency, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_downgrade_agency_yearly',
        'Downgrade to Free? from Compare plans on Agency, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_scheduled_solo',
        'Moving to Free from Solo, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_scheduled_solo_yearly',
        'Moving to Free from Solo, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_scheduled_agency',
        'Moving to Free from Agency, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_scheduled_agency_yearly',
        'Moving to Free from Agency, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_cancel_enterprise',
        'Cancel Enterprise?, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_cancel_enterprise_yearly',
        'Cancel Enterprise?, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_downgrade_enterprise',
        'Downgrade to Free? from Compare plans on Enterprise, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_downgrade_enterprise_yearly',
        'Downgrade to Free? from Compare plans on Enterprise, yearly: 19 December 2027, with its weekday',
      ),
      at(
        'free_scheduled_enterprise',
        'Moving to Free from Enterprise, monthly: 31 December 2026, with its weekday',
      ),
      at(
        'free_scheduled_enterprise_yearly',
        'Moving to Free from Enterprise, yearly: 19 December 2027, with its weekday',
      ),
      at('free_cancel_agency_yearly', 'Cancel Agency?, yearly, in French', '&lang=fr'),
      at(
        'free_downgrade_enterprise_yearly',
        'Downgrade to Free? on Enterprise, yearly, in French',
        '&lang=fr',
      ),
      at('free_scheduled_solo', 'Moving to Free from Solo, monthly, in French', '&lang=fr'),
      at(
        'free_scheduled_enterprise',
        'Moving to Free from Enterprise, monthly, in French',
        '&lang=fr',
      ),
    ],
  },
  {
    name: 'Your plan’s renewal date in the viewer’s time zone (sc-191502)',
    states: [
      at(
        'on_agency',
        'Agency, monthly, read in Auckland, the period ending 11:15 UTC: renews 14 Dec 2026',
        AUCKLAND,
      ),
      at('on_agency', 'Agency, monthly, read in London: renews 13 Dec 2026', LONDON),
      at(
        'on_agency',
        'Agency, monthly, the browser gives no zone: renews 13 Dec 2026, in UTC',
        NO_ZONE,
      ),
      at(
        'move_scheduled',
        'Agency moving to Solo, read in Auckland: renews 14 Dec 2026, moves 14 December 2026',
        AUCKLAND,
      ),
      at('move_scheduled', 'Agency moving to Solo, read in London: both on 13 December', LONDON),
      at(
        'move_scheduled',
        'Agency moving to Solo, the browser gives no zone: both on 13 December',
        NO_ZONE,
      ),
      at(
        'on_agency',
        'Agency, read in Auckland, as an Admin: the Owner’s date, no actions',
        `${AUCKLAND}&as=julien`,
      ),
      at(
        'move_scheduled',
        'Agency moving to Solo, read in Auckland, as an Admin: the Owner’s dates',
        `${AUCKLAND}&as=julien`,
      ),
      at('on_agency', 'Agency, read in Auckland, in French', `${AUCKLAND}&lang=fr`),
      at('on_agency_yearly', 'Agency, yearly, read in Auckland: renews 29 Nov 2027', AUCKLAND),
      at('on_solo', 'Solo, monthly, read in Auckland: renews 29 Dec 2026', AUCKLAND),
      at('on_solo_yearly', 'Solo, yearly, read in Auckland: renews 29 Nov 2027', AUCKLAND),
      yourPlanLink('a', 'Enterprise, monthly, read in Auckland: renews 3 Dec 2026', AUCKLAND),
      yourPlanLink('a-yearly', 'Enterprise, yearly, read in Auckland: renews 3 Nov 2027', AUCKLAND),
      yourPlanLink(
        'a-contract',
        'Enterprise on a contract, read in Auckland: runs until 1 Oct 2027',
        AUCKLAND,
      ),
      yourPlanLink('trial', 'An Enterprise trial, read in Auckland: ends 11 Jan 2027', AUCKLAND),
      yourPlanLink(
        'a-contract-13-dec',
        'Enterprise contract ending 11:15 UTC on 13 December 2026, read in Auckland: runs until 14 Dec 2026',
        AUCKLAND,
      ),
      yourPlanLink(
        'a-contract-13-dec',
        'That contract read in London: runs until 13 Dec 2026',
        LONDON,
      ),
      yourPlanLink(
        'a-contract-13-dec',
        'That contract, the browser gives no zone: runs until 13 Dec 2026, in UTC',
        NO_ZONE,
      ),
      yourPlanLink(
        'trial-13-dec',
        'Enterprise trial ending 11:15 UTC on 13 December 2026, read in Auckland: ends 14 Dec 2026',
        AUCKLAND,
      ),
      yourPlanLink('trial-13-dec', 'That trial read in London: ends 13 Dec 2026', LONDON),
      yourPlanLink(
        'trial-13-dec',
        'That trial, the browser gives no zone: ends 13 Dec 2026, in UTC',
        NO_ZONE,
      ),
      yourPlanLink('a-free', 'Free: no renewal date, nothing added', AUCKLAND),
      yourPlanLink('a-not-sold', 'Free where plans are not sold: no renewal date', AUCKLAND),
      at('on_solo_yearly', 'Solo, yearly, in this browser’s zone'),
      at('on_agency_yearly', 'Agency, yearly, in this browser’s zone'),
    ],
  },
  {
    name: 'Tier prices by the billing account’s country (sc-181855)',
    states: [
      at('compare', 'Nigeria, Tier C: Solo $25, Agency $65 a month, with VAT', '&country=NG'),
      at('compare_yearly', 'Brazil, Tier B: Solo $340, Agency $890 a year', '&country=BR'),
      at('compare', 'India, Tier C, in French', '&country=IN&lang=fr'),
      at(
        'compare_elsewhere',
        'A Nigerian account with the picker on the United Kingdom: £ prices shown',
        '&country=NG',
      ),
      at(
        'compare_elsewhere',
        'A Nigerian account with the picker on Russia: not sold, no prices',
        '&country=NG&shown=RU',
      ),
      at(
        'compare_lookup',
        'A Nigerian account choosing Brazil: its prices loading, no Buy meanwhile',
        '&country=NG',
      ),
      at(
        'compare_lookup_failed',
        'A Nigerian account choosing Brazil: its prices did not load, Try again',
        '&country=NG',
      ),
      at('compare_lookup_failed', 'The same in French', '&country=NG&lang=fr'),
      at(
        'compare',
        'A Russian account: Buy is refused, plans are not available there',
        '&country=RU',
      ),
      at(
        'buy_elsewhere',
        'Buy Solo after looking at UK prices: the price for Nigeria first',
        '&country=NG',
      ),
      at('buy_elsewhere', 'The same in French', '&country=NG&lang=fr'),
      at('buy_checkout', 'Paddle’s checkout for Solo, Nigeria: $25, NG filled in', '&country=NG'),
      at('on_solo', 'On Solo in Nigeria: Switch to yearly at $250', '&country=NG'),
      at('compare', 'The United Kingdom: list prices, no confirmation on Buy', '&country=GB'),
    ],
  },
];

export function longDate(iso: string, locale: string): string {
  return formatLongDate(`${iso}T00:00:00Z`, locale, 'UTC');
}
