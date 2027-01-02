import {
  BUYER_FEATURES,
  PLAN_FEATURE_ORDER,
  type PlanFeature,
  isShownToBuyers,
} from '../planFeatures.ts';
import { formatLongDate } from '@soirely/domain';

import { shortDate } from '../routes/app/settings/planAndBilling.ts';
import { freeMoveDate } from '../routes/app/settings/planChange.ts';
import { browserZone, renewalCutoffText } from '../routes/app/settings/renewal.ts';
import { type Currency, money } from './billing.ts';
import { NOW_WORDS } from './cancelNow.ts';
import { catalogueCompareWords } from './catalogueCompareWords.ts';
import { writtenTime } from './clock.ts';
import { type Lang, count } from './credits.ts';
import { viewerOf } from './budgetSample.ts';
import { ORG } from './dataControl.ts';
import type { LegalLang } from './legal.ts';
import { CEILING } from './eventCeiling.ts';
import { size } from './planBillingA.ts';

export type PlanKey = 'free' | 'solo' | 'agency' | 'enterprise';
export type Sales = 'self_serve' | 'contract';
export type Period = 'month' | 'year';
type Amount = number | 'unlimited';

export type LimitKey =
  'liveEvents' | 'peoplePerEvent' | 'seats' | 'emails' | 'assistant' | 'storageGb' | 'credits';

export type Feature = PlanFeature;

export interface PlanTerms {
  key: PlanKey;
  sales: Sales;
  /** The catalogue's per-plan flag for "From {price} a month" on a contract plan. */
  fromLine: boolean;
  limits: Readonly<Record<LimitKey, Amount>>;
  prices: Readonly<Record<Currency, Readonly<Record<Period, number>>>>;
  features: readonly Feature[];
}

const FREE_FEATURES: readonly Feature[] = [
  'service_floor',
  'guest_list',
  'seating',
  'invitations',
  'budget',
  'vendors',
  'sms_channel',
  'whatsapp_channel',
  'assistant',
  'guest_data_deletion',
];

/** What the paid plans add to Free (sc-181851): Agency adds Branding to them. */
const SOLO_FEATURES: readonly Feature[] = [...FREE_FEATURES, 'margin', 'enquiries'];

/** sc-3928's plans of 19 Oct (migration Version20261119180000), with sc-181851's Solo and Agency between Free and Enterprise, and Guest data deletion on Free. */
export const CATALOGUE: Readonly<Record<PlanKey, PlanTerms>> = {
  free: {
    key: 'free',
    sales: 'self_serve',
    fromLine: false,
    limits: {
      liveEvents: 2,
      peoplePerEvent: 100,
      seats: 3,
      emails: 2500,
      assistant: 5,
      storageGb: 2,
      credits: 50,
    },
    prices: {
      USD: { month: 0, year: 0 },
      EUR: { month: 0, year: 0 },
      GBP: { month: 0, year: 0 },
    },
    features: FREE_FEATURES,
  },
  solo: {
    key: 'solo',
    sales: 'self_serve',
    fromLine: false,
    limits: {
      liveEvents: 10,
      peoplePerEvent: 'unlimited',
      seats: 3,
      emails: 10000,
      assistant: 25,
      storageGb: 20,
      credits: 500,
    },
    prices: {
      USD: { month: 49, year: 490 },
      EUR: { month: 45, year: 450 },
      GBP: { month: 39, year: 390 },
    },
    features: SOLO_FEATURES,
  },
  agency: {
    key: 'agency',
    sales: 'self_serve',
    fromLine: false,
    limits: {
      liveEvents: 30,
      peoplePerEvent: 'unlimited',
      seats: 10,
      emails: 30000,
      assistant: 50,
      storageGb: 50,
      credits: 1500,
    },
    prices: {
      USD: { month: 129, year: 1290 },
      EUR: { month: 119, year: 1190 },
      GBP: { month: 99, year: 990 },
    },
    features: [...SOLO_FEATURES, 'branding'],
  },
  enterprise: {
    key: 'enterprise',
    sales: 'contract',
    fromLine: true,
    limits: {
      liveEvents: 'unlimited',
      peoplePerEvent: 'unlimited',
      seats: 'unlimited',
      emails: 100000,
      assistant: 100,
      storageGb: 100,
      credits: 3000,
    },
    prices: {
      USD: { month: 249, year: 2490 },
      EUR: { month: 229, year: 2290 },
      GBP: { month: 199, year: 1990 },
    },
    features: [...SOLO_FEATURES, 'branding', 'email_domains', 'audit_log', 'api'],
  },
};

export const PLAN_ORDER: readonly PlanKey[] = ['free', 'solo', 'agency', 'enterprise'];
export type PaidKey = Exclude<PlanKey, 'free'>;
export const LIMIT_ORDER: readonly LimitKey[] = [
  'liveEvents',
  'peoplePerEvent',
  'seats',
  'emails',
  'assistant',
  'storageGb',
  'credits',
];
export { PLAN_FEATURE_ORDER as FEATURE_ORDER };

/** The features Pricing and Compare plans list. Support's overrides keep FEATURE_ORDER. */
export const SHOWN_FEATURES: readonly Feature[] = BUYER_FEATURES;

export type Catalogue = Readonly<Record<PlanKey, PlanTerms>>;

export function catalogueOf(selfServe: boolean, fromLine = true): Catalogue {
  return {
    free: CATALOGUE.free,
    solo: CATALOGUE.solo,
    agency: CATALOGUE.agency,
    enterprise: {
      ...CATALOGUE.enterprise,
      sales: selfServe ? 'self_serve' : 'contract',
      fromLine,
    },
  };
}

function rankOf(plan: PlanKey): number {
  return PLAN_ORDER.indexOf(plan);
}

/** `buy` is sc-181851's Paddle checkout for Solo or Agency from Free. Between Solo and Agency (sc-181853) the move up asks with today's amount and the move down is the Downgrade dialog, both only in the interval the organisation is billed in; `elsewhere` is any other move between paid plans, and Solo and Agency to each other where sc-181853's moves are left out (sc-181851 on its own), which has no step here; `compare_only` is Solo or Agency seen from Enterprise, a move no story offers. */
export type BoxStep =
  | 'current'
  | 'talk'
  | 'upgrade'
  | 'buy'
  | 'downgrade'
  | 'move_up'
  | 'other_interval'
  | 'elsewhere'
  | 'renewing'
  | 'cancel_renewing'
  | 'compare_only';

const MOVABLE: readonly PlanKey[] = ['solo', 'agency'];

export function stepOf(
  target: PlanTerms,
  current: PlanKey,
  chosen: Period = 'month',
  billed: Period = chosen,
  moves = true,
  renewing = false,
): BoxStep {
  if (target.key === current) return 'current';
  if (target.key === 'free') return renewing ? 'cancel_renewing' : 'downgrade';
  if (target.sales === 'contract') return 'talk';
  if (current === 'free') return target.key === 'enterprise' ? 'upgrade' : 'buy';
  if (current === 'enterprise') return 'compare_only';
  if (!moves || !MOVABLE.includes(current) || !MOVABLE.includes(target.key)) return 'elsewhere';
  if (renewing) return 'renewing';
  if (chosen !== billed) return 'other_interval';

  return rankOf(target.key) > rankOf(current) ? 'move_up' : 'downgrade';
}

export interface Meter {
  liveEvents: number;
  /** Live or draft events over Free's 100 people, companion places counted. */
  overPeople: number;
  seats: number;
  settings: readonly Feature[];
}

export const FREE_METER: Meter = { liveEvents: 2, overPeople: 0, seats: 3, settings: [] };

/** On Enterprise from the test catalogue, and still the same on Free after leaving it: nothing is deleted. */
export const ENTERPRISE_METER: Meter = {
  liveEvents: 7,
  overPeople: 3,
  seats: 6,
  settings: ['email_domains'],
};

/** How many of the events, each given by its people, are over Free's 100. */
export function overFree(people: readonly number[]): number {
  const most = limitOf(CATALOGUE.free, 'peoplePerEvent') ?? Infinity;

  return people.filter((one) => one > most).length;
}

/** On Solo (sc-181851): four live events and one over Free's 100 people, so Downgrade has something to say. */
export const SOLO_METER: Meter = { liveEvents: 4, overPeople: 1, seats: 3, settings: [] };

/** On Agency (sc-181853): over Solo's 10 live events and 3 seats, so the move down to Solo has something to say. Branding is set too, and no line names it (sc-215001). */
export const AGENCY_METER: Meter = {
  liveEvents: 12,
  overPeople: 1,
  seats: 5,
  settings: ['branding'],
};

export const TODAY = '2026-11-28';
export const PERIOD_END = '2026-12-02';
export const NEXT_MONTH = '2026-12-28';
export const NEXT_YEAR = '2027-11-28';
/** A period half run, so the move up's prorated amount is visibly a part of the difference. */
export const MID_PERIOD = '2026-12-13';
/** sc-193875's fixtures, read on 18 Dec 2026: a month ending this year, a year ending next. */
export const FREE_TODAY = '2026-12-18';
export const FREE_MONTH_END = '2026-12-31';
export const FREE_YEAR_END = '2027-12-19';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The provider's preview of a switch to yearly today, as a sample: the year, less what is left of the month. */
export function yearlyDue(
  plan: PlanTerms,
  currency: Currency,
  renews: string,
  today: string = TODAY,
): number {
  const left = Math.round(
    (Date.parse(`${renews}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS,
  );
  const cents = (amount: number) => Math.round(amount * 100);
  const price = plan.prices[currency];

  return (cents(price.year) - cents((price.month * left) / 30)) / 100;
}

function daysLeft(renews: string, today: string): number {
  return Math.max(
    0,
    Math.round((Date.parse(`${renews}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS),
  );
}

/** Paddle's `prorated_immediately` preview of a move up, as a sample: the difference between the two prices for the days left of the period. */
export function moveDue(
  from: PlanTerms,
  to: PlanTerms,
  currency: Currency,
  period: Period,
  renews: string,
  today: string = TODAY,
): { due: number; days: number } {
  const days = daysLeft(renews, today);
  const length = period === 'year' ? 365 : 30;
  const difference =
    Math.round(to.prices[currency][period] * 100) - Math.round(from.prices[currency][period] * 100);

  return { due: Math.round((difference * Math.min(days, length)) / length) / 100, days };
}

/** Whose clock a Solo or Agency move is dated by (sc-191451): the viewer's browser zone, UTC when the browser gives none, and the UTC time of day the period ends. */
export interface MoveClock {
  zone: string;
  /** HH:MM in UTC. */
  renewsAt: string;
}

const SAMPLE_RENEWS_AT = '09:14';
const RENEWS_AT_SHAPE = /^([01]\d|2[0-3]):[0-5]\d$/u;

function knownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });

    return true;
  } catch {
    return false;
  }
}

/** `&zone=` stands in for the browser's zone (`none` for a browser that gives none), and `&renewal=HH:MM` moves the period's end within its day; with neither, the demo dates moves as the product does in this browser. */
export function moveClockOf(zone: string | null, renewsAt: string | null): MoveClock {
  return {
    zone: zone === 'none' ? 'UTC' : zone != null && knownZone(zone) ? zone : browserZone(),
    renewsAt: renewsAt != null && RENEWS_AT_SHAPE.test(renewsAt) ? renewsAt : SAMPLE_RENEWS_AT,
  };
}

export function renewalInstant(renews: string, clock: MoveClock): string {
  return `${renews}T${clock.renewsAt}:00Z`;
}

/** The long date a Solo or Agency move lands, a next payment falls, in the viewer's zone. */
export function moveDate(renews: string, locale: string, clock: MoveClock): string {
  return formatLongDate(renewalInstant(renews, clock), locale, clock.zone);
}

/** Your plan's renewal date (sc-191502): the same instant as a move's, in the plan's short date and the viewer's zone. */
export function renewsOn(renews: string, locale: string, clock: MoveClock): string {
  return shortDate(renewalInstant(renews, clock), locale, clock.zone);
}

export function cutoffText(renews: string, locale: string, clock: MoveClock): string {
  return renewalCutoffText(renewalInstant(renews, clock), locale, clock.zone);
}

/** A sample sales tax for the United States buyer, whose catalogue prices are before tax: Paddle's preview adds it by the billing address. */
const SAMPLE_SALES_TAX = 0.08875;

/** What a move up's confirmation shows from Paddle's preview: the total due today with tax, the tax in it, and the next payment (sc-181853, Decided 16 Dec, upgrade charge confirmation). */
export interface MoveTerms {
  total: number;
  tax: number;
  /** Whether the tax is added to the price, rather than already in it. */
  added: boolean;
  currency: Currency;
  nextDate: string;
  nextPrice: number;
}

export function moveTerms(
  due: number,
  buyer: Buyer,
  currency: Currency,
  nextDate: string,
  nextPrice: number,
): MoveTerms {
  if (buyer.withTax) {
    const total = taxed(due, buyer);

    return { total, tax: cents(total - due), added: false, currency, nextDate, nextPrice };
  }
  const tax = cents(due * (buyer.rate > 0 ? buyer.rate : SAMPLE_SALES_TAX));

  return { total: cents(due + tax), tax, added: true, currency, nextDate, nextPrice };
}

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export const RECHECK_DRIFT = 0.06;

export type TermChange = 'total' | 'tax' | 'currency' | 'next_date' | 'next_price';

/** Which of the terms the owner saw differ in the fresh preview: any one asks for another confirmation. */
export function termsChanged(seen: MoveTerms, fresh: MoveTerms): TermChange[] {
  const changes: TermChange[] = [];
  if (seen.total !== fresh.total) changes.push('total');
  if (seen.tax !== fresh.tax) changes.push('tax');
  if (seen.currency !== fresh.currency) changes.push('currency');
  if (seen.nextDate !== fresh.nextDate) changes.push('next_date');
  if (seen.nextPrice !== fresh.nextPrice) changes.push('next_price');

  return changes;
}

export function termText(
  change: TermChange,
  terms: MoveTerms,
  locale: string,
  clock: MoveClock,
): string {
  if (change === 'currency') return terms.currency;
  if (change === 'next_date') return moveDate(terms.nextDate, locale, clock);
  if (change === 'tax') return money(terms.tax, terms.currency, locale);
  if (change === 'next_price') return money(terms.nextPrice, terms.currency, locale);

  return money(terms.total, terms.currency, locale);
}

export function renewalAfter(iso: string, period: Period): string {
  const at = new Date(`${iso}T00:00:00Z`);
  if (period === 'year') at.setUTCFullYear(at.getUTCFullYear() + 1);
  else at.setUTCMonth(at.getUTCMonth() + 1);

  return at.toISOString().slice(0, 10);
}

/** The end of the billing period a moment falls in, counted from the purchase. */
export function periodEndAfter(boughtAt: string, period: Period, at: string): string {
  let end = boughtAt.slice(0, 10);
  while (`${end}${boughtAt.slice(10)}` <= at) end = renewalAfter(end, period);

  return end;
}

export function upgradeDue(plan: PlanTerms, currency: Currency): number {
  return plan.prices[currency].month;
}

export function houseDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, HOUSE_DATE).format(new Date(`${iso}T00:00:00Z`));
}

const HOUSE_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
};

/** The date a move takes effect: Solo's in the viewer's zone (sc-191451), Free's with its year, and the house date otherwise. */
export function movesOn(
  from: PlanKey,
  to: PlanKey,
  ends: string,
  locale: string,
  clock: MoveClock,
): string {
  if (to === 'solo') return moveDate(ends, locale, clock);
  if (to === 'free' && from !== 'free') {
    return freeMoveDate(renewalInstant(ends, clock), locale, clock.zone);
  }

  return houseDate(ends, locale);
}

export const TALK_WINDOW_MS = DAY_MS;

export type TalkAnswer = { sent: number } | { already: number };

/** The server's rule as the demo plays it: one request per organisation in 24 hours; a repeat sends nothing and gives the first one's time. */
export function answerTalk(lastAt: number | null, at: number): TalkAnswer {
  return lastAt != null && at - lastAt < TALK_WINDOW_MS ? { already: lastAt } : { sent: at };
}

export function sentWhen(sentAt: number, now: number, locale: string, lang: LegalLang): string {
  const day = (at: number) => new Date(at).toDateString();
  const time = writtenTime(new Date(sentAt), locale);
  const today = day(sentAt) === day(now);
  if (lang === 'fr') return `${today ? 'aujourd’hui' : 'hier'} à ${time}`;
  if (lang !== 'en') return time;

  return `${today ? 'today' : 'yesterday'} at ${time}`;
}

/** Only billing.manage gets See plans on sc-87's read-only line: the Owner, read from the Budget demo's viewer. The quotes demo's `?state=lead` is Ana, its Lead. */
export function seesPlans(as: string | null, state: string | null): boolean {
  return viewerOf(state === 'lead' ? 'ana' : as).role === 'Owner';
}

type Words = (typeof COMPARE_WORDS)[Lang];

const fromCatalogue = new Map<LegalLang, Words>();

/** English and French as the demo words them; Spanish and Portuguese from the product's catalogue (sc-223490). */
export function compareWords(lang: LegalLang): Words {
  if (lang === 'en' || lang === 'fr') return COMPARE_WORDS[lang];
  const words = fromCatalogue.get(lang) ?? catalogueCompareWords(lang, COMPARE_WORDS.en);
  fromCatalogue.set(lang, words);

  return words;
}

function amountWords(amount: Amount, key: LimitKey, locale: string, w: Words): string {
  if (amount === 'unlimited') return w.unlimited;
  if (key === 'storageGb') return size(amount * 1e9, locale);

  return count(amount, locale);
}

/** What a buyer is told a plan allows: where the catalogue has no people limit, the most any event holds (sc-223959). */
export function shownAmount(plan: PlanTerms, key: LimitKey): Amount {
  const own = plan.limits[key];

  return key === 'peoplePerEvent' && own === 'unlimited' ? CEILING : own;
}

export function limitCell(plan: PlanTerms, key: LimitKey, locale: string, lang: LegalLang): string {
  return amountWords(shownAmount(plan, key), key, locale, compareWords(lang));
}

export function includes(plan: PlanTerms, feature: Feature): boolean {
  return plan.features.includes(feature);
}

export type TaxName = 'vat' | 'sales_tax' | 'gst' | 'iva';

/** sc-3940's per-country row for the sample buyer: USD a United States buyer, prices before sales tax; EUR and GBP a buyer in France or the UK, prices with 20% VAT unless the account has a tax ID. */
export interface Buyer {
  tax: TaxName;
  rate: number;
  withTax: boolean;
}

export function buyerOf(currency: Currency, taxId: boolean): Buyer {
  if (currency === 'USD') return { tax: 'sales_tax', rate: 0, withTax: false };

  return { tax: 'vat', rate: 0.2, withTax: !taxId };
}

/** An amount with the buyer's tax on it, to the cent, worked in whole cents and basis points so 249 at 7.5% is 267.68 and not a float's 267.67. */
export function taxed(amount: number, buyer: Buyer): number {
  return Math.round((amount * 100 * (10000 + Math.round(buyer.rate * 10000))) / 10000) / 100;
}

/** A price as this buyer pays it: with tax where the buyer's prices include it, else the price and the tax it is before. */
export function priceText(
  amount: number,
  currency: Currency,
  buyer: Buyer,
  locale: string,
  lang: LegalLang,
): string {
  const w = compareWords(lang);
  if (amount === 0) return money(0, currency, locale);
  if (buyer.withTax) return money(taxed(amount, buyer), currency, locale);

  return w.plusTax(money(amount, currency, locale), w.taxNames[buyer.tax]);
}

/** The line under Compare plans' table: only where its prices are with tax, since a price before tax already says so. */
export function taxLine(buyer: Buyer, lang: LegalLang): string | null {
  return buyer.withTax ? compareWords(lang).taxIncluded[buyer.tax] : null;
}

export interface PriceLines {
  main: string;
  under: string | null;
}

export function priceLines(
  plan: PlanTerms,
  currency: Currency,
  locale: string,
  lang: LegalLang,
  buyer: Buyer = buyerOf(currency, false),
): PriceLines {
  const w = compareWords(lang);
  const month = priceText(plan.prices[currency].month, currency, buyer, locale, lang);
  if (plan.sales === 'contract') {
    return plan.fromLine
      ? { main: w.fromMonth(month), under: w.soldByContract }
      : { main: w.soldByContract, under: null };
  }
  if (plan.prices[currency].year === 0) return { main: w.perMonth(month), under: null };

  return {
    main: w.perMonth(month),
    under: w.orYear(priceText(plan.prices[currency].year, currency, buyer, locale, lang)),
  };
}

/** Compare plans' head for the interval chosen (sc-181851): a self-serve paid plan shows that interval's price alone; Free and a contract plan read as before. */
export function periodLines(
  plan: PlanTerms,
  period: Period,
  currency: Currency,
  locale: string,
  lang: LegalLang,
  buyer: Buyer = buyerOf(currency, false),
): PriceLines {
  const price = plan.prices[currency];
  if (plan.sales === 'contract' || price.year === 0) {
    return priceLines(plan, currency, locale, lang, buyer);
  }
  const w = compareWords(lang);
  const text = priceText(price[period], currency, buyer, locale, lang);

  return { main: period === 'month' ? w.perMonth(text) : w.perYear(text), under: null };
}

function limitOf(plan: PlanTerms, key: LimitKey): number | null {
  const amount = plan.limits[key];

  return amount === 'unlimited' ? null : amount;
}

function list(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

export function changesFor(
  target: PlanTerms,
  current: PlanTerms,
  meter: Meter,
  locale: string,
  lang: LegalLang,
): string[] {
  const w = compareWords(lang);
  if (target.key === current.key) return [w.nothing];
  const n = (value: number) => count(value, locale);
  const amount = (plan: PlanTerms, key: LimitKey) => amountWords(plan.limits[key], key, locale, w);
  const monthly = (plan: PlanTerms) =>
    (['emails', 'assistant', 'storageGb', 'credits'] as const).map((key) => amount(plan, key));
  const down = rankOf(target.key) < rankOf(current.key);
  const events = limitOf(target, 'liveEvents');
  const people = limitOf(target, 'peoplePerEvent');
  const seats = limitOf(target, 'seats');
  const settings = meter.settings.filter(isShownToBuyers);
  const lines: string[] = [];

  if (down) {
    if (events != null && meter.liveEvents > events) {
      lines.push(w.eventsOver(meter.liveEvents, n(meter.liveEvents), n(events)));
    }
    if (people != null && meter.overPeople > 0) {
      lines.push(w.peopleOver(meter.overPeople, n(meter.overPeople), n(people)));
    }
    if (seats != null && meter.seats > seats) lines.push(w.seatsOver(n(meter.seats), n(seats)));
  } else {
    const was = w.names[current.key];
    const raised = (now: number | null, then: number | null, have: number) =>
      then != null && have >= then && (now == null || now > then);
    const eventsWas = limitOf(current, 'liveEvents');
    if (raised(events, eventsWas, meter.liveEvents)) {
      lines.push(
        w.eventsFreed(
          n(meter.liveEvents),
          n(eventsWas ?? 0),
          was,
          events == null ? null : n(events),
        ),
      );
    }
    if (people == null && limitOf(current, 'peoplePerEvent') != null && meter.overPeople > 0) {
      lines.push(w.peopleFreed(meter.overPeople, n(meter.overPeople), n(CEILING)));
    }
    const seatsWas = limitOf(current, 'seats');
    if (raised(seats, seatsWas, meter.seats)) {
      lines.push(
        w.seatsFreed(n(meter.seats), n(seatsWas ?? 0), was, seats == null ? null : n(seats)),
      );
    }
  }

  lines.push(w.monthly(monthly(target), list(monthly(current), locale)));

  if (down) {
    const off = settings.filter((one) => includes(current, one) && !includes(target, one));
    if (off.length > 0) {
      lines.push(w.settingsOff(w.names[current.key], off.map((one) => w.features[one]).join(', ')));
    }
  } else {
    const back = settings.filter((one) => includes(target, one) && !includes(current, one));
    if (back.length > 0) lines.push(w.settingsBack(back.map((one) => w.features[one]).join(', ')));
    const gained = target.features.filter(
      (one) => isShownToBuyers(one) && !includes(current, one) && !back.includes(one),
    );
    if (gained.length > 0)
      lines.push(
        w.adds(
          list(
            gained.map((one) => w.features[one]),
            locale,
          ),
        ),
      );
  }

  return lines;
}

type Monthly = readonly [string, string, string, string] | readonly string[];

/** The board's English, and French for the 320 check: proposals for [en] and l10n, except the title, settled 27 Nov. */
export const COMPARE_WORDS = {
  en: {
    title: 'Compare plans',
    close: 'Close',
    caption: 'The plans, their limits and what each includes',
    yourPlan: 'Your plan',
    names: { free: 'Free', solo: 'Solo', agency: 'Agency', enterprise: 'Enterprise' } as Readonly<
      Record<PlanKey, string>
    >,
    perMonth: (price: string) => `${price} a month`,
    perYear: (price: string) => `${price} a year`,
    orYear: (price: string) => `or ${price} a year`,
    fromMonth: (price: string) => `From ${price} a month`,
    soldByContract: 'Sold by contract',
    plusTax: (price: string, tax: string) => `${price} plus ${tax}`,
    taxNames: { vat: 'VAT', sales_tax: 'sales tax', gst: 'GST', iva: 'IVA' } as Readonly<
      Record<TaxName, string>
    >,
    taxIncluded: {
      vat: 'Prices include VAT.',
      sales_tax: 'Prices include sales tax.',
      gst: 'Prices include GST.',
      iva: 'Prices include IVA.',
    } as Readonly<Record<TaxName, string>>,
    limits: {
      liveEvents: 'Live events',
      peoplePerEvent: 'People per event',
      seats: 'Team seats',
      emails: 'Emails each month',
      assistant: 'Assistant requests each month',
      storageGb: 'Storage',
      credits: 'Credits each month',
    } as Readonly<Record<LimitKey, string>>,
    unlimited: 'Unlimited',
    included: 'Included',
    notIncluded: 'Not included',
    features: {
      service_floor: 'Service floor',
      guest_list: 'Guest list',
      seating: 'Seating',
      invitations: 'Invitations',
      budget: 'Budget',
      vendors: 'Vendors',
      sms_channel: 'SMS',
      whatsapp_channel: 'WhatsApp',
      assistant: 'Assistant',
      email_domains: 'Email domains',
      audit_log: 'Audit log',
      guest_data_deletion: 'Guest data deletion',
      margin: 'Margin',
      branding: 'Branding',
      api: 'API',
      enquiries: 'Enquiries',
    } as Readonly<Record<Feature, string>>,
    changes: `What changes for ${ORG}`,
    nothing: `Nothing. This is the plan ${ORG} is on.`,
    eventsOver: (n: number, have: string, allows: string) =>
      n === 1
        ? `You have ${have} live event; this plan allows ${allows}. It stays live; you cannot make another event live until you’re under ${allows}.`
        : `You have ${have} live events; this plan allows ${allows}. All ${have} stay live; you cannot make another event live until you’re under ${allows}.`,
    peopleOver: (n: number, shown: string, limit: string) =>
      n === 1
        ? `1 of your events has more than ${limit} people. It keeps every guest; you can’t add more to it.`
        : `${shown} of your events have more than ${limit} people. They keep every guest; you can’t add more to them.`,
    seatsOver: (have: string, allows: string) =>
      `You have ${have} team seats; this plan allows ${allows}. Everyone keeps their seat; you can’t invite anyone until you’re under ${allows}.`,
    eventsFreed: (have: string, allowed: string, plan: string, now: string | null) =>
      now == null
        ? `You have ${have} live events; ${plan} allows ${allowed}. This plan has no limit.`
        : `You have ${have} live events. ${plan} allows up to ${allowed}. This plan allows up to ${now}.`,
    peopleFreed: (n: number, shown: string, most: string) =>
      n === 1
        ? `1 of your events has more than 100 people. Each event on this plan can have up to ${most} people, including companion places.`
        : `${shown} of your events have more than 100 people. Each event on this plan can have up to ${most} people, including companion places.`,
    seatsFreed: (have: string, allowed: string, plan: string, now: string | null) =>
      `You use ${have} team seats. ${plan} allows up to ${allowed}. ${now == null ? 'This plan has no seat limit.' : `This plan allows up to ${now}.`}`,
    monthly: (now: Monthly, was: string) =>
      `Each month includes ${now[0]} emails, ${now[1]} assistant requests, ${now[2]} of storage and ${now[3]} credits, instead of ${was}.`,
    settingsOff: (plan: string, names: string) =>
      `These ${plan} settings switch off and keep their values: ${names}.`,
    settingsBack: (names: string) =>
      `These settings come back on with the values they kept: ${names}.`,
    adds: (names: string) => `Adds ${names}.`,
    talk: 'Talk to us',
    talkLine: `Talk to us sends Soirely ${ORG}, your name and email, and this summary.`,
    talkSending: 'Sending…',
    thanks: 'Thanks. We’ll reply within one working day.',
    already: (when: string) =>
      `Already sent ${when}, so nothing more was sent. We’ll reply within one working day.`,
    upgrade: 'Upgrade',
    interval: 'Billed',
    monthlyChoice: 'Monthly',
    yearlyChoice: 'Yearly',
    country: 'Country',
    billingLine: 'Prices depend on the country of your billing address.',
    notSold: (country: string) => `Soirely’s plans are not sold in ${country}.`,
    pricesLoading: (country: string) => `Loading prices (${country})…`,
    pricesFailed: (country: string) =>
      `Prices did not load (${country}). Try again or choose another country.`,
    tryAgain: 'Try again',
    priceFor: 'The price for your billing address',
    priceForLine: (billing: string, shown: string) =>
      `${billing} is the country of your billing address. The prices you were looking at were for another country: ${shown}.`,
    youPay: (plan: string) => `You pay: ${plan}`,
    backToPlans: 'Back to plans',
    buy: (plan: string) => `Buy ${plan}`,
    buyLine: (price: string) =>
      `Pay ${price} at the payment provider’s checkout. Your plan starts when payment is confirmed.`,
    elsewhere: 'Moving between paid plans is not offered here yet.',
    moveUp: (plan: string) => `Move to ${plan}…`,
    moveUpLine: 'See what is due today before you confirm.',
    otherMonthly:
      'Your plan is billed monthly, so this plan is offered monthly. Choose Monthly above.',
    otherYearly: 'Your plan is billed yearly, so this plan is offered yearly. Choose Yearly above.',
    askMove: (plan: string) => `Move to ${plan}?`,
    moveDays: (days: number, shown: string, plan: string) =>
      `Price difference for the remaining ${days === 1 ? '1 day' : `${shown} days`} of this billing period. ${plan} starts immediately, with its limits and features.`,
    moveNext: (date: string, price: string) => `Next payment ${date}: ${price}.`,
    goMove: (plan: string) => `Move to ${plan}`,
    moveRefused: (plan: string) =>
      `The payment provider refused the charge. Nothing was charged and ${ORG} stays on ${plan}. Update the payment method, then try again.`,
    previewing: 'Getting today’s amount from the payment provider…',
    dueToday: 'Due today',
    newPeriod: (date: string) =>
      `Billed from today: a new month starts today, with nothing used. Next payment ${date}.`,
    appliesOnPayment: 'The new limits apply once the payment is confirmed.',
    notNow: 'Not now',
    toPayment: 'Continue to payment',
    downgrade: 'Downgrade…',
    testCatalogue:
      'Test catalogue: Enterprise sold self-serve. At launch it is sold by contract, and nobody sees Upgrade, Switch to yearly, Downgrade or Cancel plan.',
    askUpgrade: (plan: string) => `Upgrade to ${plan}?`,
    askDowngrade: (plan: string) => `Downgrade to ${plan}?`,
    askCancel: (plan: string) => `Cancel ${plan}?`,
    askLine: (current: string, target: string, date: string) =>
      `${ORG} stays on ${current} until ${date}, then moves to ${target}. Nothing is deleted.`,
    keep: (plan: string) => `Keep ${plan}`,
    goDowngrade: 'Downgrade',
    goCancel: 'Cancel plan',
    cancelPlan: 'Cancel plan…',
    switchYearly: 'Switch to yearly',
    askYearly: 'Switch to yearly?',
    yearlyLine: (price: string, due: string, date: string) =>
      `${price} a year, billed from today: ${due} due today, the year less what is left of this month. A new year starts today, with nothing used. Next payment ${date}.`,
    keepMonthly: 'Keep monthly',
    yearlyRefused: (plan: string) =>
      `The payment provider refused the charge. Nothing was charged, and ${ORG} stays on ${plan}, monthly. Update the payment method, then switch again.`,
    updateMethod: 'Update payment method',
    moving: (plan: string, date: string) => `Moving to ${plan} on ${date}.`,
    keepUntil: (plan: string, at: string) => `To keep ${plan}, act before ${at}.`,
    keepUntilAsk: (plan: string, at: string) =>
      `If you change your mind, you can keep ${plan} by acting before ${at}.`,
    renewingGoesAhead: (plan: string, date: string) =>
      `Your renewal is being processed. The move to ${plan} will go ahead on ${date}.`,
    keepLate: (plan: string, target: string, date: string) =>
      `It is too late to keep ${plan}. Your renewal is being processed and the move to ${target} will go ahead on ${date}.`,
    renewingLine:
      'Your renewal is being processed. You can change plans once renewal finishes and your subscription is active.',
    cancelRenewing: NOW_WORDS.en.cutoff,
    moveLate: (plan: string) =>
      `Your renewal is being processed. Nothing was charged and ${ORG} stays on ${plan}. You can change plans once renewal finishes and your subscription is active.`,
    downgradeLate: (plan: string, date: string) =>
      `Your renewal is being processed. No change was scheduled. ${ORG} will renew on ${plan} on ${date}. You can change plans once renewal finishes and your subscription is active.`,
    taxAdded: (price: string, tax: string, name: string) => `${price} + ${tax} (${name}).`,
    taxIn: (tax: string, name: string) => `Includes ${tax} (${name}).`,
    termsChanged: (plan: string) =>
      `The payment terms have changed. Nothing was charged and ${ORG} stays on ${plan}. Review the updated terms, then confirm again if you want to switch.`,
    whatChanged: 'What changed',
    changedLine: {
      total: (was: string, now: string) => `Due today went from ${was} to ${now}.`,
      tax: (was: string, now: string) => `Tax went from ${was} to ${now}.`,
      currency: (was: string, now: string) => `The currency changed from ${was} to ${now}.`,
      next_date: (was: string, now: string) => `The next payment date changed (${was} → ${now}).`,
      next_price: (was: string, now: string) =>
        `The next payment amount went from ${was} to ${now}.`,
    } satisfies Record<TermChange, (was: string, now: string) => string>,
    unconfirmed: (plan: string) =>
      `We could not confirm the exact amount due today. Nothing was charged and ${ORG} stays on ${plan}. Try again or close this window and switch later.`,
    kept: (plan: string) => `Staying on ${plan}.`,
    downgraded: 'Nothing was deleted. Everything over Free’s limits is kept and reads as it did.',
    downgradedPaid: (plan: string) =>
      `Nothing was deleted. You can still view anything that exceeds the limits of ${plan}.`,
    yearly: (price: string, date: string) => `${price} a year, renews ${date}`,
    monthlyLine: (price: string, date: string) => `${price} a month, renews ${date}`,
  },
  fr: {
    title: 'Comparer les forfaits',
    close: 'Fermer',
    caption: 'Les forfaits, leurs limites et ce que chacun comprend',
    yourPlan: 'Votre forfait',
    names: {
      free: 'Gratuit',
      solo: 'Solo',
      agency: 'Agency',
      enterprise: 'Enterprise',
    } as Readonly<Record<PlanKey, string>>,
    perMonth: (price: string) => `${price} par mois`,
    perYear: (price: string) => `${price} par an`,
    orYear: (price: string) => `ou ${price} par an`,
    fromMonth: (price: string) => `À partir de ${price} par mois`,
    soldByContract: 'Vendu sur contrat',
    plusTax: (price: string, tax: string) => `${price} hors ${tax}`,
    taxNames: { vat: 'TVA', sales_tax: 'taxe de vente', gst: 'GST', iva: 'IVA' } as Readonly<
      Record<TaxName, string>
    >,
    taxIncluded: {
      vat: 'Les prix incluent la TVA.',
      sales_tax: 'Les prix incluent la taxe de vente.',
      gst: 'Les prix incluent la GST.',
      iva: 'Les prix incluent l’IVA.',
    } as Readonly<Record<TaxName, string>>,
    limits: {
      liveEvents: 'Événements actifs',
      peoplePerEvent: 'Personnes par événement',
      seats: 'Places d’équipe',
      emails: 'E-mails par mois',
      assistant: 'Demandes à l’assistant par mois',
      storageGb: 'Stockage',
      credits: 'Crédits par mois',
    } as Readonly<Record<LimitKey, string>>,
    unlimited: 'Illimité',
    included: 'Inclus',
    notIncluded: 'Non inclus',
    features: {
      service_floor: 'Service en salle',
      guest_list: 'Liste des invités',
      seating: 'Plan de table',
      invitations: 'Invitations',
      budget: 'Budget',
      vendors: 'Prestataires',
      sms_channel: 'SMS',
      whatsapp_channel: 'WhatsApp',
      assistant: 'Assistant',
      email_domains: 'Domaines de messagerie',
      audit_log: 'Journal d’audit',
      guest_data_deletion: 'Suppression des données des invités',
      margin: 'Marge',
      branding: 'Image de marque',
      api: 'API',
      enquiries: 'Demandes',
    } as Readonly<Record<Feature, string>>,
    changes: `Ce qui change pour ${ORG}`,
    nothing: `Rien. ${ORG} est déjà sur ce forfait.`,
    eventsOver: (n: number, have: string, allows: string) =>
      n === 1
        ? `Vous avez ${have} événement actif ; ce forfait en permet ${allows}. Il reste actif ; vous ne pourrez pas en publier d’autre avant d’être sous ${allows}.`
        : `Vous avez ${have} événements actifs ; ce forfait en permet ${allows}. Les ${have} restent actifs ; vous ne pourrez pas en publier d’autre avant d’être sous ${allows}.`,
    peopleOver: (n: number, shown: string, limit: string) =>
      n === 1
        ? `1 de vos événements compte plus de ${limit} personnes. Il garde tous ses invités ; vous ne pourrez pas en ajouter.`
        : `${shown} de vos événements comptent plus de ${limit} personnes. Ils gardent tous leurs invités ; vous ne pourrez pas en ajouter.`,
    seatsOver: (have: string, allows: string) =>
      `Vous utilisez ${have} places d’équipe. Ce forfait en autorise ${allows}. Chacun garde sa place. Vous pourrez inviter à nouveau quand vous passerez sous ${allows}.`,
    eventsFreed: (have: string, allowed: string, plan: string, now: string | null) =>
      now == null
        ? `Vous avez ${have} événements actifs ; ${plan} en permet ${allowed}. Ce forfait n’a pas de limite.`
        : `Vous avez ${have} événements actifs. Le forfait ${plan} en autorise jusqu’à ${allowed}. Celui-ci en autorise jusqu’à ${now}.`,
    peopleFreed: (n: number, shown: string, most: string) =>
      n === 1
        ? `1 de vos événements compte plus de 100 personnes. Avec ce forfait, chaque événement peut compter jusqu’à ${most} personnes, places d’accompagnants comprises.`
        : `${shown} de vos événements comptent plus de 100 personnes. Avec ce forfait, chaque événement peut compter jusqu’à ${most} personnes, places d’accompagnants comprises.`,
    seatsFreed: (have: string, allowed: string, plan: string, now: string | null) =>
      `Vous utilisez ${have} places d’équipe. Le forfait ${plan} en autorise jusqu’à ${allowed}. ${now == null ? 'Les places sont illimitées avec ce forfait.' : `Celui-ci en autorise jusqu’à ${now}.`}`,
    monthly: (now: Monthly, was: string) =>
      `Chaque mois comprend ${now[0]} e-mails, ${now[1]} demandes à l’assistant, ${now[2]} de stockage et ${now[3]} crédits, au lieu de ${was}.`,
    settingsOff: (plan: string, names: string) =>
      `Ces réglages ${plan} se désactivent et gardent leurs valeurs : ${names}.`,
    settingsBack: (names: string) =>
      `Ces réglages se réactivent avec les valeurs qu’ils ont gardées : ${names}.`,
    adds: (names: string) => `Ajoute ${names}.`,
    talk: 'Nous contacter',
    talkLine: `Nous contacter envoie à Soirely ${ORG}, votre nom et votre e-mail, et ce résumé.`,
    talkSending: 'Envoi…',
    thanks: 'Merci. Nous vous répondrons sous un jour ouvré.',
    already: (when: string) =>
      `Déjà envoyé ${when} : rien de plus n’a été envoyé. Nous vous répondrons sous un jour ouvré.`,
    upgrade: 'Passer à ce forfait',
    interval: 'Facturation',
    monthlyChoice: 'Mensuelle',
    yearlyChoice: 'Annuelle',
    country: 'Pays',
    billingLine: 'Les prix dépendent du pays de votre adresse de facturation.',
    notSold: (country: string) =>
      `Les forfaits Soirely ne sont pas vendus dans ce pays : ${country}.`,
    pricesLoading: (country: string) => `Chargement des prix pour ce pays : ${country}…`,
    pricesFailed: (country: string) =>
      `Les prix pour ce pays ne se sont pas chargés : ${country}. Réessayez, ou choisissez un autre pays.`,
    tryAgain: 'Réessayer',
    priceFor: 'Le prix pour votre adresse de facturation',
    priceForLine: (billing: string, shown: string) =>
      `Pays de votre adresse de facturation : ${billing}. Les prix que vous regardiez étaient ceux d’un autre pays : ${shown}.`,
    youPay: (plan: string) => `Vous payez: ${plan}`,
    backToPlans: 'Retour aux forfaits',
    buy: (plan: string) => `Acheter ${plan}`,
    buyLine: (price: string) =>
      `Réglez ${price} sur la page du prestataire de paiement. Votre forfait s’active dès confirmation du paiement.`,
    elsewhere: 'Le passage d’un forfait payant à un autre n’est pas encore proposé ici.',
    moveUp: (plan: string) => `Passer à ${plan}…`,
    moveUpLine: 'Affiche le montant à payer aujourd’hui avant tout prélèvement.',
    otherMonthly:
      'Votre forfait est facturé au mois : ce forfait est donc proposé au mois. Choisissez Mensuelle ci-dessus.',
    otherYearly:
      'Votre forfait est facturé à l’année : ce forfait est donc proposé à l’année. Choisissez Annuelle ci-dessus.',
    askMove: (plan: string) => `Passer à ${plan} ?`,
    moveDays: (days: number, shown: string, plan: string) =>
      `${days === 1 ? 'La différence pour le jour restant' : `La différence pour les ${shown} jours restants`} de cette période. ${plan} commence tout de suite, avec ses limites et ses fonctionnalités.`,
    moveNext: (date: string, price: string) => `Prochain paiement ${date} : ${price}.`,
    goMove: (plan: string) => `Passer à ${plan}`,
    moveRefused: (plan: string) =>
      `Le prestataire de paiement a refusé le prélèvement. Rien n’a été débité, et ${ORG} reste sur ${plan}. Mettez à jour le moyen de paiement, puis réessayez.`,
    previewing: 'Montant du jour demandé au prestataire de paiement…',
    dueToday: 'À payer aujourd’hui',
    newPeriod: (date: string) =>
      `Facturé à partir d’aujourd’hui : un nouveau mois commence aujourd’hui, sans rien d’utilisé. Prochain paiement ${date}.`,
    appliesOnPayment: 'Les nouvelles limites s’appliquent une fois le paiement confirmé.',
    notNow: 'Pas maintenant',
    toPayment: 'Continuer vers le paiement',
    downgrade: 'Passer à un forfait inférieur…',
    testCatalogue:
      'Catalogue de test : Enterprise vendu en libre-service. Au lancement, il est vendu sur contrat.',
    askUpgrade: (plan: string) => `Passer à ${plan} ?`,
    askDowngrade: (plan: string) => `Passer à ${plan} ?`,
    askCancel: (plan: string) => `Résilier ${plan} ?`,
    askLine: (current: string, target: string, date: string) =>
      `${ORG} reste sur ${current} jusqu’au ${date}, puis passe à ${target}. Rien n’est supprimé.`,
    keep: (plan: string) => `Garder ${plan}`,
    goDowngrade: 'Passer au forfait inférieur',
    goCancel: 'Résilier le forfait',
    cancelPlan: 'Résilier le forfait…',
    switchYearly: 'Passer à l’annuel',
    askYearly: 'Passer à l’annuel ?',
    yearlyLine: (price: string, due: string, date: string) =>
      `${price} par an, facturé à partir d’aujourd’hui : ${due} à payer aujourd’hui, l’année moins ce qui reste de ce mois. Une nouvelle année commence aujourd’hui, sans rien d’utilisé. Prochain paiement ${date}.`,
    keepMonthly: 'Garder le mensuel',
    yearlyRefused: (plan: string) =>
      `Le prestataire de paiement a refusé le prélèvement. Rien n’a été débité, et ${ORG} reste sur ${plan}, au mois. Mettez à jour le moyen de paiement, puis réessayez.`,
    updateMethod: 'Mettre à jour le moyen de paiement',
    moving: (plan: string, date: string) => `Passage à ${plan} le ${date}.`,
    keepUntil: (plan: string, at: string) =>
      `Pour garder le forfait ${plan}, faites-en la demande avant le ${at}.`,
    keepUntilAsk: (plan: string, at: string) =>
      `Si vous changez d’avis, vous pouvez demander à garder le forfait ${plan} avant le ${at}.`,
    renewingGoesAhead: (plan: string, date: string) =>
      `Votre renouvellement est en cours. Le passage au forfait ${plan} aura lieu le ${date}.`,
    keepLate: (plan: string, target: string, date: string) =>
      `Vous ne pouvez plus garder le forfait ${plan}. Votre renouvellement est en cours et le passage au forfait ${target} aura lieu le ${date}.`,
    renewingLine:
      'Votre renouvellement est en cours. Vous pourrez changer de forfait une fois le renouvellement terminé, si votre abonnement est actif.',
    cancelRenewing: NOW_WORDS.fr.cutoff,
    moveLate: (plan: string) =>
      `Votre renouvellement est en cours. Rien n’a été débité et ${ORG} conserve le forfait ${plan}. Vous pourrez changer de forfait une fois le renouvellement terminé, si votre abonnement est actif.`,
    downgradeLate: (plan: string, date: string) =>
      `Votre renouvellement est en cours. Aucun changement n’a été programmé. Le ${date}, ${ORG} renouvelle le forfait ${plan}. Vous pourrez changer de forfait une fois le renouvellement terminé, si votre abonnement est actif.`,
    taxAdded: (price: string, tax: string, name: string) => `${price} + ${tax} (${name}).`,
    taxIn: (tax: string, name: string) => `Dont ${tax} (${name}).`,
    termsChanged: (plan: string) =>
      `Les conditions de paiement ont changé. Rien n’a été débité et ${ORG} conserve le forfait ${plan}. Vérifiez les nouvelles conditions, puis confirmez à nouveau si vous souhaitez changer de forfait.`,
    whatChanged: 'Ce qui a changé',
    changedLine: {
      total: (was: string, now: string) =>
        `Le montant à payer aujourd’hui passe de ${was} à ${now}.`,
      tax: (was: string, now: string) => `Le montant de la taxe passe de ${was} à ${now}.`,
      currency: (was: string, now: string) => `La devise passe de ${was} à ${now}.`,
      next_date: (was: string, now: string) =>
        `La date du prochain paiement a changé (${was} → ${now}).`,
      next_price: (was: string, now: string) =>
        `Le montant du prochain paiement passe de ${was} à ${now}.`,
    } satisfies Record<TermChange, (was: string, now: string) => string>,
    unconfirmed: (plan: string) =>
      `Nous n’avons pas pu confirmer le montant exact à payer aujourd’hui. Rien n’a été débité et ${ORG} conserve le forfait ${plan}. Réessayez ou fermez cette fenêtre pour changer de forfait plus tard.`,
    kept: (plan: string) => `Vous restez sur ${plan}.`,
    downgraded:
      'Rien n’a été supprimé. Tout ce qui dépasse les limites du forfait Gratuit est conservé et reste consultable comme avant.',
    downgradedPaid: (plan: string) =>
      `Rien n’a été supprimé. Tout ce qui dépasse les limites du forfait ${plan} reste consultable.`,
    yearly: (price: string, date: string) => `${price} par an, renouvelé le ${date}`,
    monthlyLine: (price: string, date: string) => `${price} par mois, renouvelé le ${date}`,
  },
} satisfies Record<Lang, unknown>;
