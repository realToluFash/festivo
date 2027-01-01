import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { Text } from '../Text.tsx';

export function UnconfirmedCancelLine({ words }: { words: string }) {
  return (
    <View style={styles.right} testID="messages.cancelUnconfirmed">
      <ReadOut words={words} style={styles.line}>
        <View style={styles.clock}>
          <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
        <Text size={14} weight="medium" wholeLines={1.45} style={styles.words}>
          {words}
        </Text>
      </ReadOut>
    </View>
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 5 },
  line: {
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
  },
  clock: { paddingTop: tokens.spaceHair },
  words: { flexShrink: 1 },
});
