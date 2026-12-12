import { openBrowserAsync } from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, type TextStyle, View } from 'react-native';

import { config } from '../config.ts';
import { currentLocale } from '../i18n/index.ts';
import { legalAddress } from '../kit/legalAddress.ts';
import { type TermsInk, termsPieces, termsSpoken, termsUnits } from '../kit/termsLine.ts';
import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

const SIZE = 14;
const LINE = 1.45;

/** The line founding puts over its button (sc-150522): the name in ink, Terms underlined, and the whole line the link, 44 high, opening the web's /terms in the in-app browser. Flush puts the press area's spare height above the words. */
export function TermsLine({
  name,
  testID,
  flush = false,
}: {
  /** Null on the sign-up step, which never names the organisation (pm, #153042). */
  name: string | null;
  testID: string;
  flush?: boolean;
}) {
  const { t } = useTranslation();
  const pieces = termsPieces(t, name);

  return (
    <Pressable
      onPress={() =>
        void openBrowserAsync(legalAddress(config.webBaseUrl, 'terms', currentLocale())).catch(
          () => {},
        )
      }
      style={({ pressed }) => [styles.hit, flush && styles.flush, pressed && styles.pressed]}
      accessibilityRole="link"
      accessibilityLabel={termsSpoken(pieces)}
      accessibilityHint={t('createOrganisation.termsHint')}
      testID={testID}
    >
      <View
        style={styles.row}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {termsUnits(pieces).map((unit, at) => (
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
