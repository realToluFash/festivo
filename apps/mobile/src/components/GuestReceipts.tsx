import type { ReplyReceipt } from '@soirely/api-client';
import { formatReceiptMoment, receiptRowOf } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { DeliveryMark } from './MessageMarks.tsx';
import { type ListItem, Row } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

/** sc-4328: one "Reply received" row per receipt that fell due, newest first, under the answer row; sc-3942's word and shape, with no action. */
export function receiptItems(
  receipts: readonly ReplyReceipt[],
  timeZone: string,
  locale: string,
  t: TFunction,
): ListItem[] {
  const title = t('guestList.replyReceived');

  return receipts.map((receipt) => {
    const row = receiptRowOf(receipt);
    const state = t(`eventMessages.${row.stateKey}`);
    const line =
      receipt.at == null
        ? state
        : `${state} · ${formatReceiptMoment(receipt.at, timeZone, locale)}`;
    const why = whyWords(row.why, t);

    return {
      key: `receipt.${receipt.id}`,
      inset: 40,
      row: (
        <Row
          title={title}
          lead={<LineIcon name="mail" />}
          below={
            <View style={styles.below}>
              <View style={styles.state}>
                <DeliveryMark mark={row.mark} />
                <Text size={14} weight="medium" style={styles.secondary}>
                  {line}
                </Text>
              </View>
              {why != null && (
                <Text size={14} weight="medium" style={styles.secondary}>
                  {why}
                </Text>
              )}
            </View>
          }
          accessibilityLabel={[title, line, why].filter(Boolean).join(', ')}
          accessibilityRole="text"
          testID={`guest.receipt.${receipt.id}`}
        />
      ),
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

const styles = StyleSheet.create({
  below: { gap: tokens.spaceXxs },
  state: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  secondary: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
});
