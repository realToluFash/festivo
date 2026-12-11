import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { TERMS_WORDS as W, termsName, termsSentence } from './terms.ts';

const SIZE = 14;

/** The one line founding adds over its button (sc-150522): the name in ink, Terms underlined. Text takes no press, so the whole line is the link, 44 high, and opens /terms as sc-29938 does. */
export function TermsLine({ name, testID }: { name: string; testID: string }) {
  const named = termsName(name);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/demo/legal-link', params: { doc: 'terms' } })}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
      accessibilityRole="link"
      accessibilityLabel={termsSentence(name)}
      accessibilityHint="Opens Soirely’s Terms."
      testID={testID}
    >
      <Text size={SIZE} weight="medium" muted style={styles.line}>
        {W.creating}
        {named == null ? (
          W.yours
        ) : (
          <Text size={SIZE} weight="semibold" style={styles.ink}>
            {named}
          </Text>
        )}
        {W.accept}
        <Text size={SIZE} weight="semibold" style={[styles.ink, styles.link]}>
          {W.terms}
        </Text>
        {W.after}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  line: { lineHeight: SIZE * 1.45 },
  ink: { color: tokens.colorInk },
  link: { textDecorationLine: 'underline' },
});
