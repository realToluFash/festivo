import { minorMoney, minorOf } from './budgetLines.ts';
import { type Translate } from './eventWords.ts';
import { listFormat, numberFormat } from './locales.ts';

/** The shapes `@soirely/api-client` reads as `EventPayers` and `PayerCover`; only what the words read. */
export interface PayersInput {
  currency: string;
  payers: readonly { id: string; name: string; share: { confirmed: string } | null }[];
}

export type CoverHowInput =
  | { mode: 'one' }
  | { mode: 'percent'; percent: string }
  | { mode: 'fixed'; amount: string }
  | { mode: 'rest'; after: readonly { payerId: string; amount: string }[] };

export function shortPercent(percent: string, locale: string): string {
  return numberFormat(locale, { maximumFractionDigits: 2 }).format(Number(percent));
}

const nameOf = (payers: PayersInput, id: string): string =>
  payers.payers.find((one) => one.id === id)?.name ?? '';

export function inPayerOrder<T extends { payerId: string }>(
  parts: readonly T[],
  payers: PayersInput,
): T[] {
  const at = (id: string) => payers.payers.findIndex((one) => one.id === id);

  return [...parts].sort((a, b) => at(a.payerId) - at(b.payerId));
}

/** A payer's part of one cost in words (sc-91): "all of it", "half", "25%", "£400.00, a fixed amount", "what is left after Mum’s £400.00". Each client's `t` is scoped to its payers' words (`payers.` on the web, `eventBudget.payers.` in the app). */
export function coverWords(
  t: Translate,
  payers: PayersInput,
  how: CoverHowInput,
  locale: string,
): string {
  if (how.mode === 'one') return t('allOfIt');
  if (how.mode === 'percent')
    return Number(how.percent) === 50
      ? t('half')
      : t('percentOf', { percent: shortPercent(how.percent, locale) });
  if (how.mode === 'fixed')
    return t('fixedPart', { amount: minorMoney(how.amount, payers.currency, locale) });

  return t('whatIsLeft', {
    after: listFormat(locale, { type: 'conjunction' }).format(
      inPayerOrder(how.after, payers).map((one) =>
        t('theirs', {
          name: nameOf(payers, one.payerId),
          amount: minorMoney(one.amount, payers.currency, locale),
        }),
      ),
    ),
  });
}

/** The payers whose share moved since the last read, and the first of them for the live line; null when no share moved. */
export function movedShare(
  was: PayersInput,
  now: PayersInput,
): { name: string; by: number; down: boolean; ids: string[] } | null {
  const moves = now.payers.flatMap((payer) => {
    const before = was.payers.find((one) => one.id === payer.id);
    if (before?.share == null || payer.share == null) return [];
    const by =
      minorOf(payer.share.confirmed, now.currency) - minorOf(before.share.confirmed, now.currency);

    return by === 0 ? [] : [{ id: payer.id, name: payer.name, by }];
  });
  const first = moves[0];

  return first == null
    ? null
    : {
        name: first.name,
        by: Math.abs(first.by),
        down: first.by < 0,
        ids: moves.map((one) => one.id),
      };
}
