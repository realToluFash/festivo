import { useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { NAME_MIN, wordsOf } from './wordBreaks.ts';

/** One line a name column may hold: its words, their size, and what sits before them (a glyph and its gap). */
export type ProbeLine = { words: string; size: number; lead?: number };

/** A name column never narrower than the longest word of any line it may hold (nor NAME_MIN), and never wider than its row: when the two cannot sit side by side, what is beside the name wraps under it (sc-125245). */
export function useWholeWords() {
  const [row, setRow] = useState(0);
  const [word, setWord] = useState(0);
  const widest = Math.max(NAME_MIN, word);
  return {
    minWidth: row === 0 ? NAME_MIN : Math.min(widest, row),
    onRow: (e: LayoutChangeEvent) => setRow(e.nativeEvent.layout.width),
    onWord: (e: LayoutChangeEvent) => setWord(Math.ceil(e.nativeEvent.layout.width)),
  };
}

/** Lays every word of every line out one per line, unseen, so its width is the widest word the column has to keep whole. */
export function WordProbe({
  lines,
  onLayout,
}: {
  lines: readonly ProbeLine[];
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  return (
    <View
      style={styles.probe}
      onLayout={onLayout}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      accessible={false}
    >
      {lines.map((l) => (
        <Text
          key={l.words}
          size={l.size}
          weight="semibold"
          style={{ paddingLeft: l.lead ?? 0 }}
          accessible={false}
        >
          {wordsOf(l.words, Platform.OS)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', top: 0, left: 0, opacity: 0, alignItems: 'flex-start' },
});
