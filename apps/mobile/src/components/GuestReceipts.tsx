import type { TFunction } from 'i18next';
import { StyleSheet, View } from 'react-native';

import type { ReceiptLine } from '../kit/receiptLines.ts';
import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { DeliveryMark } from './MessageMarks.tsx';
import { type ListItem, Row } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

/** sc-4328: one "Reply received" row per receipt that fell due, newest first, under the answer row; sc-3942's word and shape, with no action. */
export function receiptItems(lines: readonly ReceiptLine[], t: TFunction): ListItem[] {
  const title = t('guestList.replyReceived');

  return lines.map(({ id, mark, line, why }) => {
    return {
      key: `receipt.${id}`,
      inset: 40,
      row: (
        <Row
          title={title}
          lead={<LineIcon name="mail" />}
          below={
            <View style={styles.below}>
              <View style={styles.state}>
                <DeliveryMark mark={mark} />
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
          testID={`guest.receipt.${id}`}
        />
      ),
    };
  });
}

const styles = StyleSheet.create({
  below: { gap: tokens.spaceXxs },
  state: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  secondary: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
});
