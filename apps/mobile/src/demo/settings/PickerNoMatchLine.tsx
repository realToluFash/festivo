import { StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { Line } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';

/** Reads a search's no-match line out once typing stops, leaving focus in the field; `typed` is the search as it stands. */
export function useNoMatchReadOut(words: string | null, typed: string): void {
  useReadOut(words, { afterTyping: typed, quietAtMount: true });
}

/** The line in the list's place, on the search field's left edge as Account's is. */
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
