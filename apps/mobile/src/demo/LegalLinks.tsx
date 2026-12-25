import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { Text } from '../components/Text.tsx';
import { CappedWholeWords } from '../components/Title.tsx';
import { legalStacks, legalWordRoom } from '../kit/legalLine.ts';
import { WEIGHTS, type WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { type LegalDoc, legalWord } from './legalLinks.ts';

type Part = LegalDoc | 'dot';

/** Terms · Privacy (sc-29938): one centred line of two text links, each 44 high; they leave the app for the in-app browser. Settings passes `appWords` and reads the app's own words; Welcome and Create account stay English, as the rest of them is (sc-74249). Where the line is wider than its room, the links sit one above the other, whole, and the dot goes; a word wider than the line by itself steps down, never below its size, as Sign out does (sc-66900). */
export function LegalLinks({
  style,
  appWords = false,
}: {
  style?: StyleProp<ViewStyle>;
  appWords?: boolean;
}) {
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState({ terms: 0, dot: 0, privacy: 0 });
  const stacked = legalStacks(widths, room);
  const measure = (part: Part) => (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setWidths((was) => (was[part] === width ? was : { ...was, [part]: width }));
  };

  return (
    <View
      style={[styles.line, stacked && styles.stacked, style]}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      <LegalLink doc="terms" appWords={appWords} room={room} onLayout={measure('terms')} />
      {stacked ? null : (
        <Text
          size={LINK.size}
          weight={LINK_WEIGHT}
          accessible={false}
          importantForAccessibility="no"
          style={[styles.secondary, styles.dot]}
          onLayout={measure('dot')}
        >
          ·
        </Text>
      )}
      <LegalLink doc="privacy" appWords={appWords} room={room} onLayout={measure('privacy')} />
    </View>
  );
}

/** Privacy by itself, centred on a door code step (sc-206779). Docked, its 44 runs into the least padding a dock keeps under it, so it takes less from the fields with the keys up. */
export function PrivacyLink({ docked = false }: { docked?: boolean }) {
  const [room, setRoom] = useState(0);

  return (
    <View
      style={[styles.line, docked && styles.docked]}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      <LegalLink doc="privacy" appWords={false} room={room} />
    </View>
  );
}

const LINK = tokens.typeSmallStrong;
const LINK_WEIGHT =
  (Object.keys(WEIGHTS) as WeightName[]).find((name) => WEIGHTS[name] === String(LINK.weight)) ??
  'medium';

function LegalLink({
  doc,
  appWords,
  room,
  onLayout,
}: {
  doc: LegalDoc;
  appWords: boolean;
  room: number;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/demo/legal-link', params: { doc } })}
      onLayout={onLayout}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      accessibilityRole="link"
      testID={`demo.legal.${doc}`}
    >
      <CappedWholeWords
        size={LINK.size}
        weight={LINK_WEIGHT}
        room={legalWordRoom(room)}
        style={styles.secondary}
      >
        {legalWord(doc, appWords ? t : null)}
      </CappedWholeWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  stacked: { flexDirection: 'column' },
  docked: { marginBottom: -tokens.spaceLg },
  link: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary, textAlign: 'center' },
  dot: { flexShrink: 0 },
});
