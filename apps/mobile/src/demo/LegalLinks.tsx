import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Text } from '../components/Text.tsx';
import { WEIGHTS, type WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { type LegalDoc, legalWord } from './legalLinks.ts';

/** Terms · Privacy (sc-29938): one centred line of two text links, each 44 high; they leave the app for the in-app browser. Settings passes `appWords` and reads the app's own words; Welcome and Create account stay English, as the rest of them is (sc-74249). */
export function LegalLinks({
  style,
  appWords = false,
}: {
  style?: StyleProp<ViewStyle>;
  appWords?: boolean;
}) {
  return (
    <View style={[styles.line, style]}>
      <LegalLink doc="terms" appWords={appWords} />
      <Text
        size={LINK.size}
        weight={LINK_WEIGHT}
        accessible={false}
        importantForAccessibility="no"
        style={styles.secondary}
      >
        ·
      </Text>
      <LegalLink doc="privacy" appWords={appWords} />
    </View>
  );
}

const LINK = tokens.typeSmallStrong;
const LINK_WEIGHT =
  (Object.keys(WEIGHTS) as WeightName[]).find((name) => WEIGHTS[name] === String(LINK.weight)) ??
  'medium';

function LegalLink({ doc, appWords }: { doc: LegalDoc; appWords: boolean }) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/demo/legal-link', params: { doc } })}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      accessibilityRole="link"
      testID={`demo.legal.${doc}`}
    >
      <Text size={LINK.size} weight={LINK_WEIGHT} style={styles.secondary}>
        {legalWord(doc, appWords ? t : null)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  link: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
});
