import { StyleSheet, View } from 'react-native';

import { ShapeMark } from '../../components/StatusMark.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark, MessageGlyph } from './MessageMarks.tsx';
import type { MarkKey, ReachLine } from './MessagesSample.ts';

export function ReachMark({
  mark,
  held,
  waits,
  side,
}: {
  mark: MarkKey;
  held?: boolean | undefined;
  waits?: boolean | undefined;
  side: number;
}) {
  if (waits === true)
    return <MessageGlyph name="clock" size={side} ink={tokens.colorAttentionText} weight={2.4} />;
  if (held === true) return <ShapeMark kind="paused" side={side} ink={tokens.colorAttention} />;

  return <DeliveryMark mark={mark} side={side} />;
}

function Under({ words }: { words: string }) {
  return (
    <Text
      size={14}
      weight="medium"
      accessible={false}
      wholeLines={1.4}
      style={[styles.secondary, styles.under]}
    >
      {words}
    </Text>
  );
}

/** One channel line under a person's name, as the product's `Thread.tsx` `Line`: the mark, the state word in semibold ink, then `· reason` in medium secondary. `grouped` when the person's row already reads the line out. */
export function ReachLineRow({ line, grouped = false }: { line: ReachLine; grouped?: boolean }) {
  return (
    <View
      style={styles.line}
      accessible={!grouped}
      accessibilityLabel={
        grouped ? undefined : [line.word, line.reason, line.under].filter(Boolean).join(', ')
      }
    >
      <View style={styles.markAt}>
        <ReachMark mark={line.mark} held={line.held} waits={line.waits} side={15} />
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
        {line.under != null && <Under words={line.under} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  markAt: { paddingTop: tokens.spaceHair },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxs },
  roomy: { flexGrow: 1 },
  under: { width: '100%' },
  secondary: { color: tokens.colorInkSecondary },
});
