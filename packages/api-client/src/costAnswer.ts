import { type Translate, minorDigits, numberFormat } from '@soirely/domain';

import {
  type BudgetLine,
  type MovedLine,
  type WhatIf,
  type WhatIfChange,
  asWhatIf,
} from './budget.ts';

/** The assistant's read tool for a cost question (sc-108): sc-86's what-if, never the model's arithmetic. */
export const COST_TOOL = 'cost_change';

/** The Budget area's own context, which both clients ask in on Budget (sc-108). */
export const BUDGET_CONTEXT = 'budget';

/** sc-86's answer to a cost question as `cost_change` returns it, kept with the turn on the web and in the app. */
export type CostCard =
  | {
      kind: 'costed';
      whatIf: WhatIf;
      changes: Readonly<Record<WhatIfChange, number>>;
      now: Readonly<Record<WhatIfChange, number>> & { coming: number };
    }
  | { kind: 'unmatched' }
  | {
      kind: 'refused';
      reason: 'too_large' | 'below_zero' | 'refused';
      change: string;
      count: number;
    };

const CHANGES: readonly WhatIfChange[] = ['guests', 'tables', 'staff_hours', 'days'];
const BELOW_ZERO: readonly WhatIfChange[] = ['tables', 'staff_hours', 'days'];

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

const text = (raw: unknown): string => (typeof raw === 'string' ? raw : '');

function counts(raw: unknown): Record<WhatIfChange, number> {
  const one = record(raw);

  return Object.fromEntries(
    CHANGES.map((change) => [change, typeof one[change] === 'number' ? one[change] : 0]),
  ) as Record<WhatIfChange, number>;
}

export function costCardOf(result: unknown): CostCard {
  const body = record(result);

  if (body.costed === true) {
    const whatIf = asWhatIf(body);
    const asked = record(body.asked);
    const now = record(asked.now);
    if (whatIf != null)
      return {
        kind: 'costed',
        whatIf,
        changes: counts(asked.changes),
        now: { ...counts(now), coming: typeof now.coming === 'number' ? now.coming : 0 },
      };
  }
  if (body.reason === 'unmatched') return { kind: 'unmatched' };

  return {
    kind: 'refused',
    reason: body.reason === 'too_large' || body.reason === 'below_zero' ? body.reason : 'refused',
    change: text(body.change),
    count: typeof body.count === 'number' ? body.count : 0,
  };
}

export function rateFigure(amount: string, currency: string, locale: string): string {
  const digits = /\.0*$/u.test(amount) || !amount.includes('.') ? 0 : minorDigits(currency);

  return numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount as unknown as number);
}

export function unitOf(t: Translate, basis: string): string {
  return basis === 'fixed' || basis === 'per_staff_hour' || basis === 'from_menu'
    ? ''
    : t(`budgetAssist.unit.${basis}`);
}

export function stillWords(
  t: Translate,
  card: Extract<CostCard, { kind: 'costed' }>,
): string | null {
  if (card.changes.guests !== 0) return t('budgetAssist.nothingPerGuest');
  if (card.changes.days !== 0) return t('budgetAssist.nothingPerDay');

  return null;
}

export function costRefusalWords(t: Translate, card: CostCard): string | null {
  if (card.kind === 'costed') return null;
  if (card.kind === 'unmatched') return t('budgetAssist.unmatched');
  if (card.reason === 'too_large')
    return `${t('budgetAssist.couldNotCost')} ${t('budgetAssist.overLimit')}`;
  if (card.reason === 'below_zero' && BELOW_ZERO.some((one) => one === card.change))
    return `${t('budgetAssist.couldNotCost')} ${t(`budgetAssist.belowZero.${card.change}`, { count: card.count })}`;

  return t('budgetAssist.couldNotCost');
}

const isZero = (amount: string): boolean => Number(amount) === 0;

export function signed(amount: string, currency: string, locale: string): string {
  const digits = Number.isInteger(Number(amount)) ? 0 : minorDigits(currency);

  return numberFormat(locale, {
    style: 'currency',
    currency,
    signDisplay: 'exceptZero',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount as unknown as number);
}

export function headlineWords(
  t: Translate,
  whatIf: WhatIf,
  locale: string,
): { figure: string; lands: string | null; up: boolean | null } {
  const settled = whatIf.confirmed.delta;
  const ifAll = whatIf.potential.delta;
  const money = (amount: string) => signed(amount, whatIf.currency, locale);

  if (isZero(settled) && isZero(ifAll) && whatIf.lines.length === 0)
    return { figure: t('budgetAssist.noChange'), lands: null, up: null };
  const moved = isZero(ifAll) ? settled : ifAll;
  const up = Number(moved) >= 0;
  const lands = isZero(settled)
    ? t('budgetAssist.ifAllCome')
    : settled === ifAll
      ? t('budgetAssist.both')
      : null;
  const figure =
    lands == null
      ? t('budgetAssist.split', { settled: money(settled), ifAll: money(ifAll) })
      : money(moved);

  return {
    figure: whatIf.fullCostKnown ? figure : t('budgetAssist.atLeast', { amount: figure }),
    lands,
    up,
  };
}

export function askedAsWords(t: Translate, card: Extract<CostCard, { kind: 'costed' }>): string {
  return CHANGES.filter((change) => card.changes[change] !== 0)
    .map((change) => {
      const by = card.changes[change];
      const from = card.now[change];
      const words = t(`budgetAssist.asked.${change}_${by > 0 ? 'more' : 'fewer'}`, {
        count: Math.abs(by),
        from,
        to: from + by,
      });

      return change === 'guests'
        ? `${words} ${t('budgetAssist.comingStays', { count: card.now.coming })}`
        : words;
    })
    .join(' ');
}

const COUNTED: Readonly<Record<string, string>> = {
  per_head: 'heads',
  per_table: 'tables',
  per_staff_hour: 'staffHours',
  from_menu: 'heads',
  per_day: 'days',
};

export function movedWords(
  t: Translate,
  line: MovedLine,
  rate: Pick<BudgetLine, 'rate' | 'amount'> | null,
  currency: string,
  locale: string,
): { counts: string; change: string | null } {
  const settledMoved = line.quantity.confirmed.from !== line.quantity.confirmed.to;
  const count =
    settledMoved && line.basis !== 'per_head' ? line.quantity.confirmed : line.quantity.potential;
  const counted = t(`budgetAssist.counted.${COUNTED[line.basis] ?? 'heads'}`, {
    count: count.to,
    from: count.from,
    to: count.to,
  });
  const price = rate == null ? null : (rate.rate ?? rate.amount);
  const unit = unitOf(t, line.basis);
  const rateText =
    price == null
      ? null
      : unit === ''
        ? rateFigure(price, currency, locale)
        : t('budgetAssist.withUnit', { figure: rateFigure(price, currency, locale), unit });
  const cost = line.cost;
  const change =
    cost == null
      ? null
      : isZero(cost.confirmed.delta) || cost.confirmed.delta === cost.potential.delta
        ? signed(
            isZero(cost.confirmed.delta) ? cost.potential.delta : cost.confirmed.delta,
            currency,
            locale,
          )
        : t('budgetAssist.split', {
            settled: signed(cost.confirmed.delta, currency, locale),
            ifAll: signed(cost.potential.delta, currency, locale),
          });

  return { counts: rateText == null ? counted : `${counted} · ${rateText}`, change };
}
