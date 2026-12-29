import type { EventPayers, Payer, PayerCover, PayerPair } from '@soirely/api-client';
import {
  type Translate,
  amountOfMinor,
  coverWords,
  minorMoney,
  movedShare,
  wholeMoney,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { BudgetFigures } from './budgetStore.ts';

/** The app's `t` for the payer rules `@soirely/domain` holds, which name their words without the `eventBudget.payers.` before them. */
export function payersWords(t: TFunction): Translate {
  return (key: string, values: Record<string, string | number> = {}) =>
    t(`eventBudget.payers.${key}`, values);
}

/** Null is staff pay since erased (sc-206777). A summary rounds to whole units; a row keeps the minor unit, so rows add up to it exactly (sc-30200, "Amended, 7 Nov 2026"). */
export function pairWords(
  t: TFunction,
  pair: PayerPair | null,
  currency: string,
  locale: string,
  whole = false,
): string {
  if (pair == null) return t('eventBudget.notCounted');
  const money = whole ? wholeMoney : minorMoney;
  const low = money(pair.confirmed, currency, locale);
  const high = money(pair.potential, currency, locale);

  return Number(pair.confirmed) === Number(pair.potential)
    ? low
    : t('eventBudget.range', { low, high });
}

export type PayersShow = 'shown' | 'noCosts' | 'noPayers' | 'neither';

export function payersShow(figures: BudgetFigures): PayersShow {
  const costs = figures.budget.lines.length > 0;
  const payers = figures.payers.payers.length > 0;
  if (payers) return costs ? 'shown' : 'noCosts';

  return costs ? 'noPayers' : 'neither';
}

/** The Budget tab's row: how many payers, and No payer yet as sc-91's home row says it. */
export function payersRowLine(t: TFunction, figures: BudgetFigures, locale: string): string {
  const { payers } = figures;
  const count = payers.payers.length;
  if (count === 0) return t('eventBudget.payers.none');
  if (figures.budget.lines.length === 0 || payers.noPayer.costs === 0)
    return t('eventBudget.payers.count', { count });

  return t('eventBudget.payers.rowLine', {
    count,
    amount: pairWords(t, payers.noPayer, payers.currency, locale, true),
  });
}

export function outOfWords(t: TFunction, payers: EventPayers, locale: string): string | null {
  if (payers.total == null) return null;
  const range = pairWords(t, payers.total, payers.currency, locale, true);
  if (payers.noPayer.costs === 0) return t('eventBudget.payers.outOf', { range });

  return t('eventBudget.payers.outOfNone', {
    range,
    none: pairWords(t, payers.noPayer, payers.currency, locale, true),
    count: payers.noPayer.costs,
  });
}

/** Paid and Still to come follow sc-91's rule: shown with `vendors`, or once the event has a payment marked paid. */
export function paidShown(payers: EventPayers, payer: Payer): boolean {
  return (
    payers.paidShown && payer.paid != null && (payer.stillToCome != null || payer.share == null)
  );
}

export function stillWords(
  t: TFunction,
  payers: EventPayers,
  payer: Payer,
  locale: string,
): string {
  const still = payer.stillToCome;
  if (payer.share == null) return t('eventBudget.notCounted');
  if (still == null || (Number(still.confirmed) === 0 && Number(still.potential) === 0))
    return t('eventBudget.payers.nothingStillToCome');

  return pairWords(t, still, payers.currency, locale);
}

/** Their share's sentence: one figure is fixed whatever the replies, a range says what its two ends mean (sc-30200, "Changed, 7 Nov"). */
export function shareSentence(t: TFunction, payer: Payer): string | null {
  if (payer.share == null) return null;

  return Number(payer.share.confirmed) === Number(payer.share.potential)
    ? t('eventBudget.payers.fixedShare')
    : t('eventBudget.rangeLine');
}

/** A cost on a payer's Covers, its split in words; a split flagged on the web reads Needs new amounts, with nothing to change it here. */
export function coverLine(
  t: TFunction,
  payers: EventPayers,
  cover: PayerCover,
  locale: string,
): string {
  if (cover.how == null) return t('eventBudget.staffPayErased');
  const flagged = payers.lines.some((line) => line.id === cover.lineId && line.flagged);

  return flagged
    ? t('eventBudget.payers.needsNewAmounts')
    : coverWords(payersWords(t), payers, cover.how, locale);
}

/** The line a change from the web brings onto Who is paying, as sc-91's live line says it, and whose share moved. */
export function payersNews(
  t: TFunction,
  was: EventPayers,
  now: EventPayers,
  locale: string,
): { words: string | null; ids: ReadonlySet<string> } {
  const moved = movedShare(was, now);
  if (moved == null) return { words: null, ids: new Set() };
  const amount = minorMoney(amountOfMinor(moved.by, now.currency), now.currency, locale);

  return {
    words: t(moved.down ? 'eventBudget.payers.liveDown' : 'eventBudget.payers.liveUp', {
      name: moved.name,
      amount,
    }),
    ids: new Set(moved.ids),
  };
}

export type BudgetPage =
  { kind: 'tab' } | { kind: 'payers' } | { kind: 'payer'; id: string; name: string };

export function pageKeyOf(page: BudgetPage): string {
  return page.kind === 'payer' ? `payer.${page.id}` : page.kind;
}

/** A payer removed on the web takes their page with them, back to the list naming them; a rename follows in place (sc-30200, Decided 5 Nov). Null when the page stands as it is. */
export function pageAfter(
  page: BudgetPage,
  payers: readonly Payer[] | null,
): { page: BudgetPage; removed: string | null } | null {
  if (page.kind !== 'payer' || payers == null) return null;
  const open = payers.find((one) => one.id === page.id);
  if (open == null) return { page: { kind: 'payers' }, removed: page.name };
  if (open.name === page.name) return null;

  return { page: { ...page, name: open.name }, removed: null };
}

export function noCostsLine(t: TFunction): string {
  return t('eventBudget.payers.noCosts', {
    noCosts: t('eventBudget.noCosts'),
    onComputer: t('eventBudget.costsOnComputer'),
  });
}
