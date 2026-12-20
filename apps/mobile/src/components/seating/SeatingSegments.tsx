import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

/** One segmented control: the lit segment is selected, the others one press away. */
export function SeatingSegments<K extends string>({
  items,
  on,
  onPick,
  fit = false,
  stacked = false,
  testID,
}: {
  items: readonly { key: K; label: string; mark?: ReactNode }[];
  on: K;
  onPick: (key: K) => void;
  /** Each segment as wide as its words rather than an equal share, so no label is cut (sc-138425). */
  fit?: boolean;
  /** One segment under another, each the control's full width, so no label breaks inside a word (sc-4027). */
  stacked?: boolean;
  testID: string;
}) {
  return (
    <View
      style={[styles.segments, fit && styles.segmentsFit, stacked && styles.segmentsStacked]}
      accessibilityRole="tablist"
    >
      {items.map(({ key, label, mark }) => {
        const lit = key === on;

        return (
          <Pressable
            key={key}
            onPress={() => onPick(key)}
            style={[
              styles.segment,
              fit && styles.segmentFit,
              stacked && styles.segmentStacked,
              lit && styles.segmentOn,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: lit }}
            accessibilityLabel={label}
            testID={`${testID}.${key}`}
          >
            {mark}
            <Text
              size={14}
              weight="semibold"
              accessible={false}
              style={lit ? styles.ink : styles.secondary}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: {
    flexDirection: 'row',
    borderRadius: tokens.radiusPill,
    padding: tokens.spaceXxs,
    gap: tokens.spaceHair,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.radiusPill,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceMd,
  },
  segmentsFit: { alignSelf: 'flex-start' },
  segmentFit: { flex: 0 },
  segmentsStacked: { flexDirection: 'column' },
  segmentStacked: {
    flex: 0,
    justifyContent: 'flex-start',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  segmentOn: {
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: 1,
  },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
});
