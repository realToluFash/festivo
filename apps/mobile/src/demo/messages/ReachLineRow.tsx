import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import type { ReachLine } from './MessagesSample.ts';

/** One channel line under a person's name, as the product's `Thread.tsx` `Line`: the mark, the state word in semibold ink, then `· reason` in medium secondary. `grouped` when the person's row already reads the line out. */
export function ReachLineRow({ line, grouped = false }: { line: ReachLine; grouped?: boolean }) {
  return (
    <View
      style={styles.line}
      accessible={!grouped}
      accessibilityLabel={grouped ? undefined : [line.word, line.reason].filter(Boolean).join(', ')}
    >
      <View style={styles.markAt}>
        <DeliveryMark mark={line.mark} side={15} />
      </View>
      <View style={styles.words}>
        <Text
          size={14}
          weight="semibold"
          accessible={false}
          wholeLines={1.4}
          style={line.reason == null && styles.roomy}
        >
          {line.word}
        </Text>
        {line.reason != null && (
          <Text
            size={14}
            weight="medium"
            accessible={false}
            wholeLines={1.4}
            style={[styles.secondary, styles.roomy]}
          >
            {`· ${line.reason}`}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  markAt: { paddingTop: tokens.spaceHair },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxs },
  roomy: { flexGrow: 1 },
  secondary: { color: tokens.colorInkSecondary },
});
