import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** The alert mark and the words in Broken. Chosen by a tap it is said at once; opened on from the device it is plain text, read with the field it describes. */
export function NotAvailableLine({
  words,
  announce,
  answer,
  size = 13.5,
  testID,
}: {
  words: string;
  announce: boolean;
  answer?: unknown;
  size?: number;
  testID: string;
}) {
  useReadOut(announce ? words : null, { interrupts: true, answer });

  return (
    <View style={styles.line} {...hidden} testID={testID}>
      <View style={styles.mark}>
        <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.2} />
      </View>
      <Text
        maxFontSizeMultiplier={2}
        size={size}
        weight="medium"
        accessible={false}
        style={[styles.words, { lineHeight: size * 1.4 }]}
      >
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  mark: { paddingTop: tokens.spaceHair },
  words: { flex: 1, minWidth: 0, color: tokens.colorBroken },
});
