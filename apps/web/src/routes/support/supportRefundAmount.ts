import { minorDigits, moneyLanguage, readAmount } from '@soirely/domain';

export type RefundAmount =
  { amount: string } | { problem: 'amountBlank' | 'amountLike' | 'amountMore' | 'amountLeft' };

export function refundAmountOf(
  typed: string,
  currency: string,
  locale: string,
  left: number,
): RefundAmount {
  const plain = typed.trim();
  if (plain === '') return { problem: 'amountBlank' };
  const language = moneyLanguage(locale);
  const amount = readAmount(plain, language, currency);
  if (amount == null) {
    const negative =
      plain.startsWith('-') && readAmount(plain.slice(1), language, currency) != null;
    return { problem: negative ? 'amountMore' : 'amountLike' };
  }
  const minor = Math.round(Number(amount) * 10 ** minorDigits(currency));
  if (minor <= 0) return { problem: 'amountMore' };
  if (minor > left) return { problem: 'amountLeft' };

  return { amount };
}
