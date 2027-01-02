import { type ComponentProps, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PillWords, Words, useTextScale } from '../overviewStages/StageMarks.tsx';

const DOT_ROOM = 0.5;

/** Facts with a dot between them. One that has to go to a line of its own leaves its dot out. A screen reader hears them from what they stand by. */
export function Facts({
  facts: [first, ...more],
  centred = false,
  testID,
  ...words
}: Omit<ComponentProps<typeof PillWords>, 'children' | 'style'> & {
  facts: readonly string[];
  centred?: boolean;
}) {
  const [tops, setTops] = useState<Readonly<Record<number, number>>>({});
  const room = Math.round(words.size * DOT_ROOM * useTextScale());

  return (
    <View
      style={[styles.facts, centred && styles.centred]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      {first != null && (
        <PillWords {...words} style={[styles.fact, centred && styles.middle]}>
          {first}
        </PillWords>
      )}
      {more.map((fact, at) => {
        const split = (tops[at] ?? 0) > (tops[at - 1] ?? 0);

        return (
          <View
            key={at}
            onLayout={({ nativeEvent: { layout } }) =>
              setTops((before) =>
                before[at] === layout.y ? before : { ...before, [at]: layout.y },
              )
            }
            style={[
              styles.after,
              { paddingLeft: room },
              split && { transform: [{ translateX: centred ? -room / 2 : -room }] },
            ]}
          >
            <Words {...words} style={[styles.dot, { width: room }, split && styles.gone]}>
              ·
            </Words>
            <PillWords {...words} style={[styles.fact, centred && styles.middle]}>
              {fact}
            </PillWords>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { flexShrink: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap' },
  centred: { justifyContent: 'center' },
  fact: { flexShrink: 1, minWidth: 0 },
  middle: { textAlign: 'center' },
  after: { maxWidth: '100%', flexDirection: 'row' },
  dot: { position: 'absolute', left: 0, textAlign: 'center' },
  gone: { opacity: 0 },
});
