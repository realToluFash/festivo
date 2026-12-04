import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { NAME_MIN, wordsOf } from './wordBreaks.ts';

/** A name column never narrower than its longest word (nor NAME_MIN), and never wider than its row: when the two cannot sit side by side, what is beside the name wraps under it (sc-125245). */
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

export function WordProbe({
  name,
  size,
  onLayout,
}: {
  name: string;
  size: number;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  return (
    <Text
      size={size}
      weight="semibold"
      style={styles.probe}
      onLayout={onLayout}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      accessible={false}
    >
      {wordsOf(name)}
    </Text>
  );
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', top: 0, left: 0, opacity: 0 },
});
