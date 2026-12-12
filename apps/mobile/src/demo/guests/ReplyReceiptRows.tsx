import { StyleSheet, View } from 'react-native';

import { LineIcon } from '../../components/AccountCard.tsx';
import { DeliveryMark } from '../../components/MessageMarks.tsx';
import { type ListItem, Row } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AcPill } from '../events/EventEdits.tsx';
import { RECEIPT_WORDS, type Receipt, type RowLang, receiptLines } from './ReplyReceipt.ts';

export const RECEIPT_NOT_BUILT = 'AC, not yet built · sc-4328';

/** sc-4328: one "Reply received" row per receipt, newest first, under the answer row. No action, no answer, no credits. */
export function receiptItems(
  receipts: readonly Receipt[],
  lang: RowLang | undefined = 'en',
): ListItem[] {
  const title = RECEIPT_WORDS[lang].title;

  return receiptLines(receipts, lang).map((one) => ({
    key: `receipt.${one.id}`,
    inset: 40,
    row: (
      <Row
        title={title}
        lead={<LineIcon name="mail" />}
        below={
          <View style={styles.below}>
            <View style={styles.state}>
              <DeliveryMark mark={one.mark} />
              <Text size={14} weight="medium" style={styles.secondary}>
                {one.line}
              </Text>
            </View>
            {one.why != null && (
              <Text size={14} weight="medium" style={styles.secondary}>
                {one.why}
              </Text>
            )}
            <View style={styles.pill}>
              <AcPill words={RECEIPT_NOT_BUILT} />
            </View>
          </View>
        }
        accessibilityLabel={[title, one.line, one.why].filter(Boolean).join(', ')}
        accessibilityRole="text"
        testID={`guest.receipt.${one.id}`}
      />
    ),
  }));
}

const styles = StyleSheet.create({
  below: { gap: tokens.spaceXxs },
  state: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  secondary: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
  pill: { alignItems: 'flex-start', paddingTop: tokens.spaceXxs },
});
