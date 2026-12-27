import {
  type AgainstPlan,
  type CeilingHeld,
  type ComparedState,
  type DuePayment,
  type EventBudget,
  type EventQuotes,
} from '@soirely/api-client';
import { type Translate, minorDigits, minorMoney, wholeMoney } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The app's `t` for the budget rules `@soirely/domain` holds, which name their words without the `eventBudget.` before them. */
export function budgetWords(t: TFunction): Translate {
  return (key: string, values: Record<string, string | number> = {}) =>
    t(`eventBudget.${key}`, values);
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
      value: plan.planned == null ? t('eventBudget.notCounted') : money(plan.planned),
      line:
        plan.notPriced > 0 ? t('eventBudget.notPricedCount', { count: plan.notPriced }) : undefined,
      more: excludesStaffPay(t, plan),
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

/** A ceiling the costs are held against; null with none, or once staff pay it covered was erased. */
export function comparedOf(
  held: CeilingHeld | null | undefined,
): (CeilingHeld & { state: ComparedState }) | null {
  return held == null || held.state === 'not_compared' ? null : { ...held, state: held.state };
}

/** Beside every figure that leaves out staff pay since erased (sc-206777). */
export function excludesStaffPay(
  t: TFunction,
  of: { staffPayExcluded?: boolean },
): string | undefined {
  return of.staffPayExcluded === true ? t('eventBudget.excludesStaffPay') : undefined;
}

/** A per-head figure: with nobody to divide by it is No figure yet, and with only erased staff pay to divide, Not counted. */
export function perHeadWords(
  t: TFunction,
  budget: EventBudget,
  key: 'confirmed' | 'potential',
  locale: string,
): string {
  const { amount, heads } = budget.perHead[key];
  if (amount != null) return minorMoney(amount, budget.currency, locale);

  return t(budget[key] == null && heads > 0 ? 'eventBudget.notCounted' : 'eventBudget.noFigure');
}

export function rangeWords(t: TFunction, budget: EventBudget, locale: string): string {
  if (budget.confirmed == null || budget.potential == null) return t('eventBudget.notCounted');
  const low = wholeMoney(budget.confirmed, budget.currency, locale);
  const high = wholeMoney(budget.potential, budget.currency, locale);

  return low === high ? low : t('eventBudget.range', { low, high });
}

/** Under the card's figure, chosen from the figures as printed: one says replies do not change it, two say which is which (sc-149071); nothing where no figure is counted. */
export function figureLine(t: TFunction, budget: EventBudget, locale: string): string | null {
  if (budget.confirmed == null || budget.potential == null) return null;

  return wholeMoney(budget.confirmed, budget.currency, locale) ===
    wholeMoney(budget.potential, budget.currency, locale)
    ? t('eventBudget.payers.fixedShare')
    : t('eventBudget.rangeLine');
}

/** Figures that are not live: why the strip says so, and whether Try again or "Getting the latest…" sits under it (sc-93 #136337). */
export interface Stale {
  notUpdated: boolean;
  tryAgain: boolean;
  getting: boolean;
}

export function staleOf(seen: { live: boolean; getting: boolean; failed?: boolean }): Stale | null {
  if (seen.live) return null;
  const notUpdated = seen.failed === true;

  return { notUpdated, tryAgain: notUpdated && !seen.getting, getting: seen.getting };
}
