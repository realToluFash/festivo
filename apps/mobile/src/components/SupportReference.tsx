import { setStringAsync } from 'expo-clipboard';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { readOut } from './ReadOut.tsx';
import { TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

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
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  if (reference == null) return null;

  const label = t('supportReference.label');
  const copy = () => {
    setStringAsync(reference).then(
      () => {
        setCopied(true);
        readOut(t('supportReference.copied'));
      },
      () => setCopied(false),
    );
  };

  return (
    <View style={{ marginTop: top }} testID={testID}>
      <View
        style={styles.line}
        accessible
        accessibilityLabel={`${label} ${reference}`}
        testID={`${testID}.line`}
      >
        <Text size={SIZE} style={styles.label}>
          {label}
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
        label={copied ? t('supportReference.copied') : t('supportReference.copy')}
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
