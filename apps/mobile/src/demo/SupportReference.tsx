import { setStringAsync } from 'expo-clipboard';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { readOut } from '../components/ReadOut.tsx';
import { TextAction } from '../components/Summary.tsx';
import { Text } from '../components/Text.tsx';
import { tokens } from '../theme/tokens.ts';
import { referenceWords } from './supportReference.ts';

const SIZE = tokens.typeBodyPhone.size;

/** Under a refusal that sends the person to Soirely support: Reference and its eight characters, which can be selected, then Copy reference, which turns into a ticked Copied and is read out (sc-138902). No reference, no line. */
export function SupportReference({
  reference,
  top = tokens.spaceLg,
  testID,
}: {
  reference: string | null;
  top?: number;
  testID: string;
}) {
  const { i18n } = useTranslation();
  const words = referenceWords(i18n.language);
  const [copied, setCopied] = useState(false);

  if (reference == null) return null;

  const copy = () => {
    setStringAsync(reference).then(
      () => {
        setCopied(true);
        readOut(words.copied);
      },
      () => setCopied(false),
    );
  };

  return (
    <View style={{ marginTop: top }} testID={testID}>
      <View
        style={styles.line}
        accessible
        accessibilityLabel={`${words.reference} ${reference}`}
        testID={`${testID}.line`}
      >
        <Text size={SIZE} style={styles.label}>
          {words.reference}
        </Text>
        <Text
          size={SIZE}
          weight="semibold"
          selectable
          style={[styles.code, { letterSpacing: SIZE * 0.04 }]}
          testID={`${testID}.value`}
        >
          {reference}
        </Text>
      </View>
      <TextAction
        label={copied ? words.copied : words.copy}
        glyph={copied ? 'tick' : 'copy'}
        wraps
        onPress={copy}
        testID={`${testID}.copy`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spaceSm,
  },
  label: { color: tokens.colorInkSecondary },
  code: { color: tokens.colorInk, fontVariant: ['tabular-nums'], flexShrink: 0 },
});
