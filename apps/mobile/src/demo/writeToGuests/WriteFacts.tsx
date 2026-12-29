import { type ComponentProps, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PillWords, Words, useTextScale } from '../overviewStages/StageMarks.tsx';

const DOT_ROOM = 0.5;

/** Up to two facts with a dot between them. Where the second has to go to a line of its own the dot is left out. */
export function Facts({
  facts: [first, second],
  centred = false,
  testID,
  ...words
}: Omit<ComponentProps<typeof PillWords>, 'children' | 'style'> & {
  facts: readonly string[];
  centred?: boolean;
}) {
  const [split, setSplit] = useState(false);
  const room = Math.round(words.size * DOT_ROOM * useTextScale());

  return (
    <View style={[styles.facts, centred && styles.centred]} testID={testID}>
      {first != null && (
        <PillWords {...words} style={[styles.fact, centred && styles.middle]}>
          {first}
        </PillWords>
      )}
      {second != null && (
        <View
          onLayout={({ nativeEvent }) => setSplit(nativeEvent.layout.y > 0)}
          style={[
            styles.second,
            { paddingLeft: room },
            split && { transform: [{ translateX: centred ? -room / 2 : -room }] },
          ]}
        >
          <Words {...words} style={[styles.dot, { width: room }, split && styles.gone]}>
            ·
          </Words>
          <PillWords {...words} style={[styles.fact, centred && styles.middle]}>
            {second}
          </PillWords>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { flexShrink: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap' },
  centred: { justifyContent: 'center' },
  fact: { flexShrink: 1, minWidth: 0 },
  middle: { textAlign: 'center' },
  second: { maxWidth: '100%', flexDirection: 'row' },
  dot: { position: 'absolute', left: 0, textAlign: 'center' },
  gone: { opacity: 0 },
});
