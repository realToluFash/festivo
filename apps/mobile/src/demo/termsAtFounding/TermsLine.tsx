import { router } from 'expo-router';
import { Pressable, StyleSheet, type TextStyle, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type TermsInk, termsSentence, termsUnits } from './terms.ts';

const SIZE = 14;
const LINE = 1.45;

/** The one line founding adds over its button (sc-150522): the name in ink, Terms underlined. A Text never nests, so the words are siblings in a wrapping row, and the whole line is the link, 44 high, opening /terms as sc-29938 does. Flush puts the press area's spare height above the words, so the gap under them is the gap drawn. */
export function TermsLine({
  name,
  testID,
  flush = false,
}: {
  name: string;
  testID: string;
  flush?: boolean;
}) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/demo/legal-link', params: { doc: 'terms' } })}
      style={({ pressed }) => [styles.hit, flush && styles.flush, pressed && styles.pressed]}
      accessibilityRole="link"
      accessibilityLabel={termsSentence(name)}
      accessibilityHint="Opens Soirely’s Terms."
      testID={testID}
    >
      <View
        style={styles.row}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {termsUnits(name).map((unit, at) => (
          <View key={at} style={styles.unit}>
            {unit.map((piece, part) => (
              <Text
                key={part}
                size={SIZE}
                weight={piece.ink === 'plain' ? 'medium' : 'semibold'}
                muted={piece.ink === 'plain'}
                wholeLines={LINE}
                style={INK[piece.ink]}
                accessible={false}
              >
                {piece.text}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  flush: { justifyContent: 'flex-end' },
  pressed: { opacity: tokens.opacityPressed },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  unit: { flexDirection: 'row', flexShrink: 1 },
  ink: { color: tokens.colorInk },
  link: { color: tokens.colorInk, textDecorationLine: 'underline' },
});

const INK: Record<TermsInk, TextStyle | undefined> = {
  plain: undefined,
  name: styles.ink,
  terms: styles.link,
};
