import { type Translate } from './eventWords.ts';
import { numberFormat } from './locales.ts';
import { minorDigits } from './money.ts';

/** The shape `@soirely/api-client` reads as `BudgetLine`; only what the rules read. */
export interface BudgetLineInput {
  id: string;
  label: string;
  category: string;
  basis: string;
  rate: string | null;
  amount: string | null;
  currency: string;
  notPriced: boolean;
  quantity: { count: number; source: string; reason: string | null };
  cost: { confirmed: string } | null;
  erased?: boolean;
}

/** The shape `@soirely/api-client` reads as `EventBudget`; only what the live sentence reads. */
export interface BudgetTotalsInput {
  currency: string;
  confirmed: string | null;
  potential: string | null;
  staffPayExcluded?: boolean;
  notPriced: number;
  perHead: { confirmed: { heads: number } };
  lines: readonly BudgetLineInput[];
}

/** Never sharing a word or a mark (sc-85, 31 Oct): a line the API counts as waiting for a price is Not priced, a priced line counting 0 is Nothing yet. Staff time whose pay was erased is neither, and has no figure (sc-206777). */
export type LineState = 'priced' | 'notPriced' | 'nothingYet' | 'erased';

export function lineState(
  line: Pick<BudgetLineInput, 'basis' | 'notPriced' | 'quantity' | 'erased'>,
): LineState {
  if (line.erased === true) return 'erased';
  if (line.basis !== 'per_staff_hour' && line.basis !== 'from_menu' && line.notPriced)
    return 'notPriced';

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

export function minorOf(amount: string, currency: string): number {
  return Math.round(Number(amount) * 10 ** minorDigits(currency));
}

export function amountOfMinor(minor: number, currency: string): string {
  const digits = minorDigits(currency);

  return (minor / 10 ** digits).toFixed(digits);
}

export function categoriesOf<C extends string>(
  order: readonly C[],
  lines: readonly Pick<BudgetLineInput, 'category'>[],
): C[] {
  return order.filter((category) => lines.some((one) => one.category === category));
}

/** Each rule below takes its client's `t` scoped to the budget's own words (`budget.` on the web, `eventBudget.` in the app). */
export function rateWords(t: Translate, line: BudgetLineInput, locale: string): string | null {
  const price = line.rate ?? line.amount;
  if (price == null) return null;
  const money = minorMoney(price, line.currency, locale);

  return line.basis === 'fixed' ? money : t(`unit.${line.basis}`, { rate: money });
}

export function reasonWords(t: Translate, reason: string | null): string {
  return t(`reason.${reason ?? 'none'}`, { defaultValue: t('reason.none') });
}

export function rowLine(t: Translate, line: BudgetLineInput, locale: string): string {
  const state = lineState(line);
  const rate = rateWords(t, line, locale);

  if (state === 'erased') return t('staffPayErased');
  if (state === 'notPriced') return t('noPriceYet');
  if (state === 'nothingYet')
    return [rate, t('nothingYet'), reasonWords(t, line.quantity.reason)]
      .filter((one) => one != null)
      .join(' · ');
  if (line.basis === 'fixed') return t('source.fixed');

  const count = numberFormat(locale).format(line.quantity.count);

  if (line.basis === 'from_menu')
    return t('menuLine', { count: line.quantity.count, shown: count });

  return line.basis === 'per_staff_hour'
    ? t('staffLine', { count: line.quantity.count, hours: count })
    : t('quantityLine', {
        rate: rate ?? '',
        quantity: count,
        source: t(`source.${line.quantity.source}`),
      });
}

/** One line saying what a change from elsewhere moved (sc-85, sc-93), naming the upper figure by its printed difference when only it moved (sc-160227); null when nothing a reader sees moved. A line back with an id already shown here was put back by an Undo, not added. */
export function liveWords(
  t: Translate,
  was: BudgetTotalsInput,
  now: BudgetTotalsInput,
  locale: string,
  known: ReadonlySet<string> = new Set(),
): string | null {
  if ((was.staffPayExcluded === true) !== (now.staffPayExcluded === true)) return null;
  const [settledWas, settledNow] = [was.confirmed ?? '0', now.confirmed ?? '0'];
  const [upperWas, upperNow] = [was.potential ?? '0', now.potential ?? '0'];
  const before = new Map(was.lines.map((line) => [line.id, line]));
  const after = new Map(now.lines.map((line) => [line.id, line]));
  const added = now.lines.filter((line) => !before.has(line.id));
  const removed = was.lines.filter((line) => !after.has(line.id));
  const changed = now.lines.filter((line) => {
    const old = before.get(line.id);

    return (
      old != null &&
      (old.rate !== line.rate ||
        old.amount !== line.amount ||
        old.label !== line.label ||
        old.category !== line.category ||
        old.basis !== line.basis ||
        old.notPriced !== line.notPriced)
    );
  });
  const moved = minorOf(settledNow, now.currency) - minorOf(settledWas, was.currency);
  const by = wholeMoney(amountOfMinor(Math.abs(moved), now.currency), now.currency, locale);
  const upper = Math.round(Number(upperNow)) - Math.round(Number(upperWas));
  const upperBy = wholeMoney(String(Math.abs(upper)), now.currency, locale);
  const total =
    moved > 0
      ? t('live.up', { amount: by })
      : moved < 0
        ? t('live.down', { amount: by })
        : upper > 0
          ? t('live.upperUp', { amount: upperBy })
          : upper < 0
            ? t('live.upperDown', { amount: upperBy })
            : t('live.same');
  const count =
    now.notPriced !== was.notPriced && now.notPriced > 0
      ? ` ${t('notPricedCount', { count: now.notPriced })}.`
      : '';
  const one = added[0] ?? removed[0] ?? changed[0];
  const lines = added.length + removed.length + changed.length;

  if (lines === 1 && one != null) {
    const key =
      added.length === 1
        ? known.has(one.id)
          ? 'live.putBack'
          : lineState(one) === 'notPriced'
            ? 'live.addedNoPrice'
            : 'live.added'
        : removed.length === 1
          ? 'live.removed'
          : lineState(one) !== 'notPriced' && lineState(before.get(one.id) ?? one) === 'notPriced'
            ? 'live.priced'
            : 'live.changed';

    return `${t(key, { name: one.label, rate: rateWords(t, one, locale) ?? '', change: total })}${count}`;
  }
  if (lines > 1) return `${t('live.several', { count: lines, change: total })}${count}`;

  const heads = now.perHead.confirmed.heads - was.perHead.confirmed.heads;
  if (heads > 0) return t('live.moreHeads', { count: heads, change: total });
  if (heads < 0) return t('live.fewerHeads', { count: -heads, change: total });
  if (moved !== 0 || upperNow !== upperWas) return t('live.counts', { change: total });

  return null;
}

/** What `@soirely/api-client`'s `ApiError` answers; only what the refusal reading asks. */
export interface ProblemReader {
  is(code: string): boolean;
  fieldErrors(): Record<string, string>;
}

/** A Mark paid refusal no field can fix (sc-88): the form gives way to it, with only Close. */
export type PaymentRefusal = 'paid' | 'cancelled' | 'currency' | 'plan';

export function paymentRefusal(problem: ProblemReader | null): PaymentRefusal | null {
  if (problem == null) return null;
  if (problem.is('payment_already_paid')) return 'paid';
  if (problem.is('payment_cancelled')) return 'cancelled';
  if (problem.is('plan_required')) return 'plan';
  if (problem.fieldErrors()['currency'] != null) return 'currency';

  return null;
}
