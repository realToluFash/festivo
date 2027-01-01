import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { StyleSheet, View } from 'react-native';

import { LineIcon } from '../../components/AccountCard.tsx';
import { DeliveryMark } from '../../components/MessageMarks.tsx';
import { type ListItem, Row } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { RECEIPT_WORDS, type Receipt, type RowLang, receiptLines } from './ReplyReceipt.ts';

/** sc-4328: one "Reply received" row per receipt, newest first, under the answer row, its day written as the phone's region writes it (sc-8421). No action, no answer, no credits. */
export function receiptItems(
  receipts: readonly Receipt[],
  lang: RowLang | undefined = 'en',
): ListItem[] {
  const title = RECEIPT_WORDS[lang].title;

  return receiptLines(receipts, lang, formattingLocale(lang, getLocales()[0]?.languageTag)).map(
    (one) => ({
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
            </View>
          }
          accessibilityLabel={[title, one.line, one.why].filter(Boolean).join(', ')}
          accessibilityRole="text"
          testID={`guest.receipt.${one.id}`}
        />
      ),
    }),
  );
}

const styles = StyleSheet.create({
  below: { gap: tokens.spaceXxs },
  state: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  secondary: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
});
