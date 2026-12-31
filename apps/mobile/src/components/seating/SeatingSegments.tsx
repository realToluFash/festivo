import { Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { SeatIcon, type SeatIconName } from './SeatingMarks.tsx';

const SEGMENT_MIN_SIZE = tokens.sizeHitPhonePrimary;
const TRACK_PADDING = tokens.spaceXxs;
export const SEATING_SEGMENTS_MIN_HEIGHT = SEGMENT_MIN_SIZE + 2 * TRACK_PADDING;

/** One segmented control: the lit segment is selected, the others one press away. */
export function SeatingSegments<K extends string>({
  items,
  on,
  onPick,
  fit = false,
  stacked = false,
  radius = tokens.radiusPill,
  testID,
}: {
  items: readonly { key: K; label: string; icon?: SeatIconName }[];
  on: K;
  onPick: (key: K) => void;
  /** Each segment as wide as its words rather than an equal share, so no label is cut (sc-138425). */
  fit?: boolean;
  /** One segment under another, each the control's full width, so no label breaks inside a word (sc-4027). */
  stacked?: boolean;
  /** The track’s corners, for one whose stacked segments would stand outside a pill’s curve. */
  radius?: number;
  testID: string;
}) {
  return (
    <View
      style={[
        styles.segments,
        fit && styles.segmentsFit,
        stacked && styles.segmentsStacked,
        { borderRadius: radius },
      ]}
      accessibilityRole="tablist"
      // Android would read the box itself, which has no words, as "Tab List, null"; its tabs are still read.
      importantForAccessibility="no"
    >
      {items.map(({ key, label, icon }) => {
        const lit = key === on;
        const ink = lit ? tokens.colorInk : tokens.colorInkSecondary;

        return (
          <Pressable
            key={key}
            onPress={() => onPick(key)}
            style={[
              styles.segment,
              !fit && !stacked && styles.segmentEqual,
              fit && styles.segmentFit,
              stacked && styles.segmentStacked,
              { borderRadius: radius - TRACK_PADDING },
              lit && styles.segmentOn,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: lit }}
            accessibilityLabel={label}
            testID={`${testID}.${key}`}
          >
            {icon != null && <SeatIcon name={icon} size={16} ink={ink} />}
            <Text size={14} weight="semibold" accessible={false} style={{ color: ink }}>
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
    padding: TRACK_PADDING,
    gap: tokens.spaceHair,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    minHeight: SEGMENT_MIN_SIZE,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceMd,
  },
  segmentsFit: { alignSelf: 'flex-start' },
  segmentEqual: { flex: 1 },
  segmentFit: { minWidth: SEGMENT_MIN_SIZE },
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
});
