import type { ReplyReceipt } from '@soirely/api-client';
import { formatReceiptMoment, receiptRowOf } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { RowWords } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { DeliveryMark } from './DeliveryMark.tsx';
import { IconLead } from './GuestInvitation.tsx';
import './guestReceipts.css';

/** sc-4328: one "Reply received" row per receipt that fell due, newest first, under the answer row; sc-3942's word and shape, with no action. */
export function ReceiptRows({
  receipts,
  timeZone,
}: {
  receipts: readonly ReplyReceipt[];
  timeZone: string;
}) {
  const { t } = useTranslation();

  return receipts.map((receipt) => {
    const row = receiptRowOf(receipt);
    const state = t(`eventMessages.${row.stateKey}`);
    const why = whyWords(row.why, t);

    return (
      <li key={receipt.id} className="desk-row">
        <IconLead name="mail" />
        <RowWords
          title={t('guestList.replyReceived')}
          lines={[
            <span key="state" className="gs-receipt-state">
              <DeliveryMark kind={row.mark} />
              {receipt.at == null
                ? state
                : `${state} · ${formatReceiptMoment(receipt.at, timeZone, dateLocale())}`}
            </span>,
            ...(why == null ? [] : [why]),
          ]}
        />
      </li>
    );
  });
}

/** The receiving server's reason in plain words with its code after it, or why Soirely did not send it. */
function whyWords(why: { key: string | null; code: string | null } | null, t: TFunction) {
  if (why == null) return null;
  if (why.key == null) return why.code == null ? null : `(${why.code})`;

  const words = t(`eventMessages.${why.key}`);

  return why.code == null ? words : `${words} (${why.code})`;
}
