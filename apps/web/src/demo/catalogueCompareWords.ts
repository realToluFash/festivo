import { pluralLocale } from '@soirely/domain';
import i18next from 'i18next';

import type { COMPARE_WORDS, LimitKey } from './comparePlans.ts';
import { ORG } from './dataControl.ts';
import type { PlanFeature } from '../planFeatures.ts';

export type CatalogueLang = 'es' | 'pt';

type CompareWords = (typeof COMPARE_WORDS)['en'];

const LIMITS = {
  liveEvents: 'liveEvents',
  peoplePerEvent: 'peoplePerEvent',
  seats: 'teamSeats',
  emails: 'email',
  assistant: 'assistantDrafts',
  storageGb: 'storageBytes',
  credits: 'credits',
} as const satisfies Record<LimitKey, string>;

const TAXES = ['vat', 'sales_tax', 'gst', 'iva'] as const;

type Values = Record<string, string>;

function sayIn(lang: CatalogueLang) {
  const t = i18next.getFixedT(lang);

  return (key: string, values: Values = {}, n?: number): string => {
    const words: string = t(key, {
      skipInterpolation: true,
      ...(n != null && { count: n }),
    });

    return words.replace(/\{\{(\w+)(?:, number)?\}\}/g, (whole, name: string) => {
      return values[name] ?? whole;
    });
  };
}

/** The demo's words take an amount already written in the reader's grouping. */
const amountIn = (written: string) => Number(written.replace(/\D/g, ''));

/** sc-223490: the product's own Spanish and Portuguese for Compare plans. What the catalogue has no words for stays in the demo's English. */
export function catalogueCompareWords(lang: CatalogueLang, english: CompareWords): CompareWords {
  const page = sayIn(lang);
  const say = (key: string, values?: Values, n?: number) =>
    page(`planAndBilling.compare.${key}`, values, n);
  const organisation = ORG;
  const unlimited = say('unlimited');
  const joined = new Intl.ListFormat(pluralLocale(lang), { type: 'conjunction' });
  const each = (key: string, written = '') =>
    written === unlimited
      ? say(`monthlyItem.${key}Unlimited`)
      : say(`monthlyItem.${key}`, { count: written }, amountIn(written));
  const planNames = (key: 'free' | 'solo' | 'agency' | 'enterprise') => page(`plan.name.${key}`);
  const byKey = <Key extends string>(keys: readonly Key[], words: (key: Key) => string) =>
    Object.fromEntries(keys.map((key) => [key, words(key)])) as Record<Key, string>;

  return {
    ...english,
    title: say('title'),
    close: say('close'),
    caption: say('caption'),
    yourPlan: page('planAndBilling.yourPlan'),
    names: byKey(['free', 'solo', 'agency', 'enterprise'], planNames),
    perMonth: (price) => say('perMonth', { price }),
    perYear: (price) => say('perYear', { price }),
    orYear: (price) => say('orYear', { price }),
    fromMonth: (price) => say('fromMonth', { price }),
    soldByContract: say('soldByContract'),
    plusTax: (price, tax) => say('plusTax', { price, tax }),
    taxNames: byKey(TAXES, (key) => page(`planAndBilling.taxNames.${key}`)),
    taxIncluded: byKey(TAXES, (key) => say(`taxIncluded.${key}`)),
    limits: byKey(Object.keys(LIMITS) as LimitKey[], (key) => say(`limits.${LIMITS[key]}`)),
    unlimited,
    included: say('included'),
    notIncluded: say('notIncluded'),
    features: byKey(Object.keys(english.features) as PlanFeature[], (key) =>
      say(`features.${key}`),
    ),
    changes: say('changes', { organisation }),
    nothing: say('nothing', { organisation }),
    eventsOver: (have, allowed) => say('eventsOver', { count: have, allowed }, amountIn(have)),
    peopleOver: (n, count, allowed) => say('peopleOver', { count, allowed }, n),
    seatsOver: (have, allowed) => say('seatsOver', { count: have, allowed }, amountIn(have)),
    eventsFreed: (have, allowed, plan, next) =>
      say(
        next == null ? 'eventsFreed' : 'eventsRaised',
        { count: have, allowed, plan, ...(next != null && { next }) },
        amountIn(have),
      ),
    peopleFreed: (n, count, most) => say('peopleFreed', { count, allowed: '100', most }, n),
    seatsFreed: (have, allowed, plan, next) =>
      say(
        next == null ? 'seatsFreed' : 'seatsRaised',
        { count: have, allowed, plan, ...(next != null && { next }) },
        amountIn(have),
      ),
    monthly: (now, was) =>
      say('monthly', {
        now: joined.format([
          each('email', now[0]),
          each('drafts', now[1]),
          now[2] === unlimited
            ? say('monthlyItem.storageUnlimited')
            : say('monthlyItem.storage', { amount: now[2] ?? '' }),
          each('credits', now[3]),
        ]),
        was,
      }),
    settingsOff: (_plan, names) => say('settingsOff', { names }),
    settingsBack: (names) => say('settingsBack', { names }),
    adds: (names) => say('adds', { names }),
    talk: say('talk'),
    talkLine: say('talkLine', { organisation }),
    talkSending: say('sending'),
    thanks: say('thanks'),
    already: (time) => say('alreadyToday', { time }),
    upgrade: say('upgrade'),
    interval: say('interval'),
    monthlyChoice: say('period.month'),
    yearlyChoice: say('period.year'),
    country: page('pricing.country'),
    billingLine: page('pricing.billingAddress'),
    notSold: (country) => page('pricing.notSold', { country }),
    pricesLoading: (country) => say('pricesLoading', { country }),
    pricesFailed: (country) => say('pricesFailed', { country }),
    tryAgain: say('pricesRetry'),
    priceFor: say('priceFor'),
    priceForLine: (billing, shown) => say('priceForLine', { billing, shown }),
    youPay: (plan) => say('youPay', { plan }),
    backToPlans: say('backToPlans'),
    buy: (plan) => say('buy', { plan }),
    buyLine: (price) => say('buyLine', { price }),
    moveUp: (plan) => say('moveUp', { plan }),
    moveUpLine: say('moveUpLine'),
    otherMonthly: say('otherMonthly'),
    otherYearly: say('otherYearly'),
    askMove: (plan) => say('askMove', { plan }),
    moveDays: (days, count, plan) => say('moveDays', { count, plan }, days),
    moveNext: (date, price) => say('moveNext', { date, price }),
    goMove: (plan) => say('goMove', { plan }),
    moveRefused: (plan) => say('moveRefused', { organisation, plan }),
    previewing: say('previewing'),
    dueToday: say('dueToday'),
    newPeriod: (date) => say('newPeriod', { date }),
    appliesOnPayment: say('appliesOnPayment'),
    notNow: say('notNow'),
    toPayment: say('toPayment'),
    downgrade: say('downgrade'),
    askUpgrade: (plan) => say('askUpgrade', { plan }),
    askDowngrade: (plan) => say('askDowngrade', { plan }),
    askCancel: (plan) => say('askCancel', { plan }),
    askLine: (current, target, date) => say('askLine', { organisation, current, target, date }),
    keep: (plan) => say('keep', { plan }),
    goDowngrade: say('goDowngrade'),
    goCancel: say('goCancel'),
    cancelPlan: say('cancelPlan'),
    switchYearly: say('switchYearly'),
    askYearly: say('askYearly'),
    yearlyLine: (price, due, date) => say('yearlyLine', { price, due, date }),
    keepMonthly: say('keepMonthly'),
    moving: (plan, date) => say('moving', { plan, date }),
    taxAdded: (price, tax, name) => say('taxAdded', { price, tax, name }),
    taxIn: (tax, name) => say('taxIn', { tax, name }),
    downgraded: say('downgraded'),
    downgradedPaid: (plan) => say('downgradedPaid', { plan }),
  };
}

/** The Your plan card's words in the same languages. */
export function catalogueCardWords(lang: CatalogueLang) {
  const say = sayIn(lang);

  return {
    yourPlan: say('planAndBilling.yourPlan'),
    changePlan: say('planAndBilling.changePlan'),
    switchYearly: say('planAndBilling.compare.switchYearly'),
    free: say('plan.name.free'),
    enterprise: say('plan.name.enterprise'),
    notSold: say('planAndBilling.notSold'),
    readOnly: say('planAndBilling.status.readOnly'),
    monthly: (price: string, date: string) => say('planAndBilling.monthly', { price, date }),
    yearly: (price: string, date: string) => say('planAndBilling.yearly', { price, date }),
  };
}
