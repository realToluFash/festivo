import { openBrowserAsync } from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { config } from '../config.ts';
import { currentLocale } from '../i18n/index.ts';
import { type LegalDoc, legalAddress } from '../kit/legalAddress.ts';
import { WEIGHTS, type WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

/** Terms · Privacy (sc-29938): one centred line of two text links, each 44 high, opening the web's page in the in-app browser; the dot is not read. */
export function LegalLinks({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.line, style]}>
      <LegalLink doc="terms" />
      <Text
        size={LINK.size}
        weight={LINK_WEIGHT}
        accessible={false}
        importantForAccessibility="no"
        style={styles.secondary}
      >
        ·
      </Text>
      <LegalLink doc="privacy" />
    </View>
  );
}

const LINK = tokens.typeSmallStrong;
const LINK_WEIGHT =
  (Object.keys(WEIGHTS) as WeightName[]).find((name) => WEIGHTS[name] === String(LINK.weight)) ??
  'medium';

function LegalLink({ doc }: { doc: LegalDoc }) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={() =>
        void openBrowserAsync(legalAddress(config.webBaseUrl, doc, currentLocale())).catch(() => {})
      }
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      accessibilityRole="link"
      testID={`legal.${doc}`}
    >
      <Text size={LINK.size} weight={LINK_WEIGHT} style={styles.secondary}>
        {t(`legal.${doc}`)}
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
