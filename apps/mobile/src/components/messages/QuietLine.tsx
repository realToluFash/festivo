import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';

export function QuietLine({ line, testID }: { line: string; testID: string }) {
  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.mark}>
        <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text size={13.5} weight="semibold" style={styles.words}>
        {line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  mark: { paddingTop: 2 },
  words: { flex: 1, lineHeight: 13.5 * 1.45 },
});
