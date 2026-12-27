import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import type { Picked } from './OrganisationPicker.tsx';
import { pickerNoMatch } from './pickerNoMatch.ts';
import { useReadOut } from './ReadOut.tsx';
import { Line } from './Summary.tsx';

export function usePickerNoMatch(field: Picked, typed: string, found: number): string | null {
  const { t } = useTranslation();
  const words = pickerNoMatch(field, typed, found, t);
  useReadOut(words, { afterTyping: typed, quietAtMount: true });

  return words;
}

export function PickerNoMatchLine({ words, testID }: { words: string; testID: string }) {
  return (
    <View style={styles.line} testID={testID}>
      <Line text={words} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { paddingTop: tokens.spaceXs },
});
