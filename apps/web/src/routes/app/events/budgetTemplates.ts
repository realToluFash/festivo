import {
  type BudgetSource,
  type BudgetSourceGroupKind,
  type CalibrationCategory,
  type CalibrationVendor,
  type CostBasis,
  type SourceLine,
  type SourcePreview,
} from '@soirely/api-client';
import { listFormat, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { minorMoney, wholeMoney } from './budgetArea.ts';

export const TEMPLATE_NAME_MAX = 80;

export type NameProblem = 'blank' | 'long';

/** Refused at the field before sending; a name already taken is the server's to say. */
export function nameProblem(name: string): NameProblem | null {
  const typed = name.trim();
  if (typed === '') return 'blank';
  if ([...typed].length > TEMPLATE_NAME_MAX) return 'long';

  return null;
}

/** Below 3 a figure says it is not a pattern yet, by the count against 3 and never by a language's plural forms (sc-96, 7 Nov). */
export function fromEvents(t: TFunction, count: number): string {
  return t(count < 3 ? 'budgetTemplates.fewEvents' : 'budgetTemplates.events', { count });
}

export function groupName(
  t: TFunction,
  group: { kind: BudgetSourceGroupKind },
  type: string,
): string | null {
  if (group.kind === 'same_type') return t(`budgetTemplates.typeGroup.${type}`);
  if (group.kind === 'other_types') return t('budgetTemplates.otherTypes');
  if (group.kind === 'templates') return t('budgetTemplates.templates');

  return null;
}

export function sourceDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

export function sourceLine(t: TFunction, source: BudgetSource, locale: string): string {
  return [
    source.kind === 'template' ? t('budgetTemplates.aTemplate') : null,
    source.startsOn == null ? null : sourceDay(source.startsOn, locale),
    source.city,
    t('budgetTemplates.costs', { count: source.costs }),
    t('budgetTemplates.inCurrency', { currency: source.currency }),
  ]
    .filter((one) => one != null && one !== '')
    .join(' · ');
}

/** A rate as it is typed, to the currency's minor unit, with its unit: "£48.50 a head". */
export function rateText(
  t: TFunction,
  basis: CostBasis,
  amount: string,
  currency: string,
  locale: string,
): string {
  const money = minorMoney(amount, currency, locale);

  return basis === 'fixed' ? money : t(`budget.unit.${basis}`, { rate: money });
}

/** What it came to, in whole units: "£51 a head". */
function wholeRate(
  t: TFunction,
  basis: CostBasis,
  amount: string,
  currency: string,
  locale: string,
): string {
  const money = wholeMoney(amount, currency, locale);

  return basis === 'fixed' ? money : t(`budget.unit.${basis}`, { rate: money });
}

export function previewLine(t: TFunction, preview: SourcePreview, own: string): string | null {
  const { source } = preview;
  const count = preview.lines.length;
  if (source.currency !== own)
    return t('budgetTemplates.otherCurrencyLine', { count, currency: source.currency });
  if (source.kind === 'template')
    return t('budgetTemplates.templateLine', { count, currency: source.currency });
  if (preview.concluded === true) return t('budgetTemplates.overLine');
  if (preview.concluded === false) return t('budgetTemplates.notOverLine');

  return null;
}

function charge(t: TFunction, line: SourceLine, own: string, locale: string): string | null {
  const { charge } = line;
  if (charge == null) return null;
  if (charge.price != null)
    return t('budgetTemplates.chargedPrice', { price: minorMoney(charge.price, own, locale) });
  if (charge.markup == null || charge.charged == null) return null;
  const percent = Number(charge.markup);
  if (percent === 0) return t('budgetTemplates.atCost');

  return t('budgetTemplates.chargedAt', {
    price: rateText(t, line.basis, charge.charged, own, locale),
    percent: numberFormat(locale, { maximumFractionDigits: 1 }).format(percent),
  });
}

/** Each cost's one line: where its rate came from, or why it stays at its planned rate. */
export function lineSays(
  t: TFunction,
  line: SourceLine,
  source: BudgetSource,
  own: string,
  locale: string,
): string {
  if (line.fallback === 'other_currency')
    return t('budgetTemplates.otherCurrency', {
      currency: source.currency,
      source: source.name,
      own,
    });
  if (line.actual && line.rate != null && line.planned != null)
    return t('budgetTemplates.cameTo', {
      source: source.name,
      actual: wholeRate(t, line.basis, line.rate, own, locale),
      planned: wholeMoney(line.planned, own, locale),
    });
  if (line.fallback != null) return t(`budgetTemplates.fallback.${line.fallback}`);
  const charged = charge(t, line, own, locale);
  const basis = t(`budgetTemplates.basis.${line.basis}`);

  return charged == null ? basis : `${basis} · ${charged}`;
}

export function learnedRow(
  t: TFunction,
  learned: CalibrationCategory,
  currency: string,
  locale: string,
): { line: string; value: string } {
  const { variance } = learned;
  const gap = Number(variance.amount);
  const share =
    variance.percent == null
      ? ''
      : numberFormat(locale, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(Math.abs(Number(variance.percent)) / 100);
  const amount = wholeMoney(variance.amount.replace(/^-/, ''), currency, locale);

  return {
    line: t('budgetTemplates.plannedPaid', {
      planned: wholeMoney(learned.planned, currency, locale),
      paid: wholeMoney(learned.actual, currency, locale),
      from: fromEvents(t, learned.events),
    }),
    value:
      gap === 0
        ? t('budgetTemplates.matches')
        : t(gap > 0 ? 'budgetTemplates.over' : 'budgetTemplates.under', { amount, share }),
  };
}

export function vendorPaid(vendor: CalibrationVendor, locale: string, language: string): string {
  return listFormat(language, { type: 'conjunction' }).format(
    vendor.paid.map((one) => wholeMoney(one.amount, one.currency, locale)),
  );
}
