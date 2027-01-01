import type { ReplyReceipt } from '@soirely/api-client';
import { formatReceiptMoment, receiptRowOf } from '@soirely/domain';
import type { TFunction } from 'i18next';

export type ReceiptLine = {
  id: string;
  mark: ReturnType<typeof receiptRowOf>['mark'];
  line: string;
  why: string | null;
};

/** sc-4328: the words of each "Reply received" row, newest first as the API sends them, and none for a reader without guests.manage. */
export function receiptLinesOf(
  receipts: readonly ReplyReceipt[] | null | undefined,
  manages: boolean,
  timeZone: string,
  locale: string,
  t: TFunction,
): ReceiptLine[] {
  if (!manages || receipts == null) return [];

  return receipts.map((receipt) => {
    const row = receiptRowOf(receipt);
    const state = t(`eventMessages.${row.stateKey}`);

    return {
      id: receipt.id,
      mark: row.mark,
      line:
        receipt.at == null
          ? state
          : `${state} · ${formatReceiptMoment(receipt.at, timeZone, locale)}`,
      why: whyWords(row.why, t),
    };
  });
}

/** The receiving server's reason in plain words with its code after it, or why Soirely did not send it. */
function whyWords(why: { key: string | null; code: string | null } | null, t: TFunction) {
  if (why == null) return null;
  if (why.key == null) return why.code == null ? null : `(${why.code})`;

  const words = t(`eventMessages.${why.key}`);

  return why.code == null ? words : `${words} (${why.code})`;
}
