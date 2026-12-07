import {
  type AgainstPlan,
  type BudgetLine,
  type DuePayment,
  type EventBudget,
  type EventQuotes,
  VENDOR_CATEGORIES,
  type VendorCategory,
  linePrice,
} from '@soirely/api-client';
import { minorDigits, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** A line the API counts as waiting for a price is Not priced; a priced line counting 0 is Nothing yet. The two never share a word (sc-85, 31 Oct). */
export type LineState = 'priced' | 'notPriced' | 'nothingYet';

export function lineState(line: BudgetLine): LineState {
  if (line.basis !== 'per_staff_hour' && line.notPriced) return 'notPriced';

  return line.quantity.count === 0 ? 'nothingYet' : 'priced';
}

export function wholeMoney(amount: string, currency: string, locale: string): string {
  return numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function minorMoney(amount: string, currency: string, locale: string): string {
  const digits = minorDigits(currency);

  return numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(amount));
}

export function categoriesOf(lines: readonly BudgetLine[]): VendorCategory[] {
  return VENDOR_CATEGORIES.filter((category) => lines.some((one) => one.category === category));
}

export function costLine(t: TFunction, line: BudgetLine, locale: string): string {
  const state = lineState(line);
  const price = linePrice(line);
  const money = price == null ? null : minorMoney(price, line.currency, locale);
  const rate =
    money == null
      ? null
      : line.basis === 'fixed'
        ? money
        : t(`eventBudget.unit.${line.basis}`, { rate: money });

  if (state === 'notPriced') return t('eventBudget.noPriceYet');
  if (state === 'nothingYet')
    return [
      rate,
      t('eventBudget.nothingYet'),
      t(`eventBudget.reason.${line.quantity.reason ?? 'none'}`, {
        defaultValue: t('eventBudget.reason.none'),
      }),
    ]
      .filter((one) => one != null)
      .join(' · ');
  if (line.basis === 'fixed') return t('eventBudget.source.fixed');

  const count = numberFormat(locale).format(line.quantity.count);

  return line.basis === 'per_staff_hour'
    ? t('eventBudget.staffLine', { count: line.quantity.count, hours: count })
    : t('eventBudget.quantityLine', {
        rate: rate ?? '',
        quantity: count,
        source: t(`eventBudget.source.${line.quantity.source}`),
      });
}

export function dueSoonestFirst(due: readonly DuePayment[]): DuePayment[] {
  return [...due].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id));
}

/** The card's one payment: the first overdue, else the soonest due (budget-a-spec.md §5). */
export function cardPayment(due: readonly DuePayment[]): DuePayment | null {
  const sorted = dueSoonestFirst(due);

  return sorted.find((one) => one.overdue) ?? sorted[0] ?? null;
}

/** sc-87's not-scheduled differences, summed over every quote whose schedule is below it (Decided, 11 Nov 2026). */
export function notScheduled(quotes: EventQuotes): number {
  const digits = minorDigits(quotes.currency);
  const minor = quotes.quotes.reduce(
    (sum, quote) => sum + Math.max(0, -Math.round(Number(quote.difference) * 10 ** digits)),
    0,
  );

  return minor / 10 ** digits;
}

/** The day a date-only value names, read at noon in UTC so no zone moves it to the day before. */
export function dayOf(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export function dayWords(day: string, locale: string, long = false): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: long ? 'long' : 'short',
    month: long ? 'long' : 'short',
    day: 'numeric',
  }).format(dayOf(day));
}

export function todayIn(timeZone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function nextDay(day: string): string {
  const next = dayOf(day);
  next.setUTCDate(next.getUTCDate() + 1);

  return next.toISOString().slice(0, 10);
}

export function cardSentence(
  t: TFunction,
  payment: DuePayment,
  currency: string,
  locale: string,
  today: string,
): string {
  const words = {
    vendor: payment.vendor,
    what: payment.description,
    amount: wholeMoney(payment.amount, currency, locale),
    date: dayWords(payment.dueOn, locale),
  };
  if (payment.overdue) return t('eventBudget.card.overdue', words);
  if (payment.dueOn === nextDay(today)) return t('eventBudget.card.dueTomorrow', words);

  return t('eventBudget.card.dueOn', words);
}

/** Where `vendors` stands: on, never there (no Due next, no Paid), or lost with payments still to read. */
export type VendorsGate = 'on' | 'without' | 'readOnly';

export function vendorsGate(plan: AgainstPlan, quotes: EventQuotes): VendorsGate {
  if (plan.entitled && quotes.entitled) return 'on';

  return quotes.quotes.length > 0 ? 'readOnly' : 'without';
}

export interface PlanRow {
  key: 'planned' | 'committed' | 'paid' | 'stillToPay';
  value: string;
  line?: string | undefined;
  more?: string | undefined;
}

export function planRows(
  t: TFunction,
  plan: AgainstPlan,
  quotes: EventQuotes,
  locale: string,
): PlanRow[] {
  if (!plan.entitled) return [];
  const money = (amount: string) => minorMoney(amount, plan.currency, locale);
  const short = notScheduled(quotes);

  return [
    {
      key: 'planned',
      value: money(plan.planned),
      line:
        plan.notPriced > 0 ? t('eventBudget.notPricedCount', { count: plan.notPriced }) : undefined,
    },
    { key: 'committed', value: money(plan.committed), line: t('eventBudget.plan.quoted') },
    {
      key: 'paid',
      value: money(plan.paid),
      line: t('eventBudget.plan.markedPaid', { count: plan.payments.paid }),
    },
    {
      key: 'stillToPay',
      value: money(plan.outstanding),
      line: t('eventBudget.plan.scheduled', { count: plan.payments.outstanding }),
      more:
        short > 0
          ? t('eventBudget.plan.notScheduled', { amount: money(String(short)) })
          : undefined,
    },
  ];
}

export function rangeWords(t: TFunction, budget: EventBudget, locale: string): string {
  const low = wholeMoney(budget.confirmed, budget.currency, locale);
  const high = wholeMoney(budget.potential, budget.currency, locale);

  return low === high ? low : t('eventBudget.range', { low, high });
}
