import type {
  ComparedPlan,
  MonthlyAmounts,
  Plan,
  PlanAmount,
  PlanComparison,
  PlanDifference,
} from '@soirely/api-client';
import { formatLongDate, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { buyerFeatures, isShownToBuyers } from '../../../planFeatures.ts';
import { money, size } from './planAndBilling.ts';

export const LIMITS = [
  'liveEvents',
  'peoplePerEvent',
  'teamSeats',
  'email',
  'assistantDrafts',
  'storageBytes',
  'credits',
] as const;

export type LimitKey = (typeof LIMITS)[number];

const MET: Readonly<Record<string, LimitKey>> = {
  live_events: 'liveEvents',
  guests_per_event: 'peoplePerEvent',
  team_seats: 'teamSeats',
};

/** The first plan that allows more of the limit that was met, as a refusal or its email's link names it (sc-100169); Enterprise itself from a locked Enterprise page (sc-72241); null for any other word. */
export function roomierPlan(comparison: PlanComparison, met: string | null): Plan | null {
  if (met === 'solo' || met === 'agency' || met === 'enterprise') {
    return comparison.plans.find((one) => one.plan === met)?.plan ?? null;
  }

  const key = met == null ? undefined : MET[met];
  const own = comparison.plans.find((one) => one.plan === comparison.current);
  const allowed = key == null ? null : (own?.limits[key] ?? null);

  if (key == null || allowed == null) return null;

  const more = comparison.plans.find((one) => {
    const amount = one.limits[key];

    return amount == null || amount > allowed;
  });

  return more?.plan ?? null;
}

export function planName(plan: string, t: TFunction): string {
  return t(`plan.name.${plan}`);
}

export function amountWords(amount: PlanAmount, key: LimitKey, t: TFunction, locale: string) {
  if (amount == null) return t('planAndBilling.compare.unlimited');
  if (key === 'storageBytes') return size(amount, locale);

  return numberFormat(locale, {}).format(amount);
}

export interface PriceLines {
  main: string;
  under: string | null;
}

/** A contract plan's list price shows only when the catalogue publishes it; a self-serve plan's always does. With `tax.shown` "plus", each price is before tax and followed by "plus" the tax's name, except 0, which has nothing to add tax to (sc-3940). */
export function priceLines(
  plan: ComparedPlan,
  currency: string,
  t: TFunction,
  locale: string,
  tax?: PlanComparison['tax'],
  period?: 'month' | 'year',
): PriceLines {
  const price = plan.price;
  const shown = (amount: number) => {
    const written = money(amount, currency, locale);

    return tax?.shown === 'plus' && amount !== 0
      ? t('planAndBilling.compare.plusTax', {
          price: written,
          tax: t(`planAndBilling.taxNames.${tax.name}`),
        })
      : written;
  };
  const month = price == null ? null : shown(price.month);

  if (plan.sales === 'contract') {
    const sold = t('planAndBilling.compare.soldByContract');

    return plan.listPricePublished && month != null
      ? { main: t('planAndBilling.compare.fromMonth', { price: month }), under: sold }
      : { main: sold, under: null };
  }
  if (price == null || month == null) return { main: '', under: null };
  const main = t('planAndBilling.compare.perMonth', { price: month });
  if (price.year === 0) return { main, under: null };

  if (period != null) {
    return {
      main:
        period === 'month'
          ? main
          : t('planAndBilling.compare.perYear', { price: shown(price.year) }),
      under: null,
    };
  }

  return {
    main,
    under: t('planAndBilling.compare.orYear', { price: shown(price.year) }),
  };
}

/** The line under Compare plans' table: only where its prices include tax, since a price before tax already says "plus" the tax (sc-3940). */
export function taxLine(tax: PlanComparison['tax'], t: TFunction): string | null {
  return tax.shown === 'included' ? t(`planAndBilling.compare.taxIncluded.${tax.name}`) : null;
}

function list(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

const MONTHLY = [
  ['email', 'email'],
  ['assistantDrafts', 'drafts'],
  ['storageBytes', 'storage'],
  ['credits', 'credits'],
] as const;

function monthlyNow(amounts: MonthlyAmounts, t: TFunction, locale: string): string {
  const items = MONTHLY.map(([key, word]) => {
    const amount = amounts[key];
    if (amount == null) return t(`planAndBilling.compare.monthlyItem.${word}Unlimited`);
    if (key === 'storageBytes') {
      return t('planAndBilling.compare.monthlyItem.storage', { amount: size(amount, locale) });
    }

    return t(`planAndBilling.compare.monthlyItem.${word}`, { count: amount });
  });

  return list(items, locale);
}

function monthlyWas(amounts: MonthlyAmounts, t: TFunction, locale: string): string {
  return list(
    MONTHLY.map(([key]) => amountWords(amounts[key], key, t, locale)),
    locale,
  );
}

/** The lines under a plan for this organisation: nothing under its own. */
export function changeLines(
  changes: PlanDifference | null,
  current: string,
  organisation: string,
  t: TFunction,
  locale: string,
): string[] {
  if (changes == null) return [t('planAndBilling.compare.nothing', { organisation })];
  const { eventsOver, peopleOver, seatsOver, eventsFreed, peopleFreed, seatsFreed } = changes;
  const feature = (key: string) => t(`planAndBilling.compare.features.${key}`);
  const settingsOff = changes.settingsOff.filter(isShownToBuyers);
  const settingsBack = changes.settingsBack.filter(isShownToBuyers);
  const adds = buyerFeatures(changes.adds);
  const lines: string[] = [];
  const own = planName(current, t);

  if (eventsOver != null) {
    lines.push(
      t('planAndBilling.compare.eventsOver', {
        count: eventsOver.have,
        allowed: eventsOver.allowed,
      }),
    );
  }
  if (peopleOver != null) {
    lines.push(
      t('planAndBilling.compare.peopleOver', {
        count: peopleOver.events,
        allowed: peopleOver.allowed,
      }),
    );
  }
  if (seatsOver != null) {
    lines.push(
      t('planAndBilling.compare.seatsOver', { count: seatsOver.have, allowed: seatsOver.allowed }),
    );
  }
  if (eventsFreed != null) {
    lines.push(
      t(
        changes.eventsAllowed != null
          ? 'planAndBilling.compare.eventsRaised'
          : 'planAndBilling.compare.eventsFreed',
        {
          count: eventsFreed.have,
          allowed: eventsFreed.allowed,
          next: changes.eventsAllowed,
          plan: own,
        },
      ),
    );
  }
  if (peopleFreed != null) {
    lines.push(
      t('planAndBilling.compare.peopleFreed', {
        count: peopleFreed.events,
        allowed: peopleFreed.allowed,
        most: peopleFreed.most,
      }),
    );
  }
  if (seatsFreed != null) {
    lines.push(
      t(
        changes.seatsAllowed != null
          ? 'planAndBilling.compare.seatsRaised'
          : 'planAndBilling.compare.seatsFreed',
        {
          count: seatsFreed.have,
          allowed: seatsFreed.allowed,
          next: changes.seatsAllowed,
          plan: own,
        },
      ),
    );
  }

  lines.push(
    t('planAndBilling.compare.monthly', {
      now: monthlyNow(changes.monthly, t, locale),
      was: monthlyWas(changes.monthlyWas, t, locale),
    }),
  );

  if (settingsOff.length > 0) {
    lines.push(
      t('planAndBilling.compare.settingsOff', {
        names: settingsOff.map(feature).join(', '),
      }),
    );
  }
  if (settingsBack.length > 0) {
    lines.push(
      t('planAndBilling.compare.settingsBack', {
        names: settingsBack.map(feature).join(', '),
      }),
    );
  }
  if (adds.length > 0) {
    lines.push(
      t('planAndBilling.compare.adds', {
        names: list(adds.map(feature), locale),
      }),
    );
  }

  return lines;
}

/** "Wednesday, Dec 2": the day a period ends or a payment falls due. */
export function longDay(
  iso: string,
  locale: string,
  options: Pick<Intl.DateTimeFormatOptions, 'year' | 'timeZone'> = {},
): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(new Date(iso));
}

export function freeMoveDate(iso: string, locale: string, timeZone: string): string {
  return longDay(iso, locale, { year: 'numeric', timeZone });
}

export function planChangeDate(
  target: Plan,
  iso: string,
  locale: string,
  timeZone: string,
): string {
  if (target === 'free') return freeMoveDate(iso, locale, timeZone);
  if (target === 'solo') return formatLongDate(iso, locale, timeZone);

  return longDay(iso, locale);
}

/** When the first request went, for the answer to a repeat within 24 hours. */
export function alreadySent(sentAt: string, now: Date, t: TFunction, locale: string): string {
  const sent = new Date(sentAt);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(sent);

  return sent.toDateString() === now.toDateString()
    ? t('planAndBilling.compare.alreadyToday', { time })
    : t('planAndBilling.compare.alreadyOn', { time, date: longDay(sentAt, locale) });
}
