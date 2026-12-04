import { Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

const HEIGHT = 44;

/** One segmented control: the lit segment is selected, the others one press away. */
export function SeatingSegments<K extends string>({
  items,
  on,
  onPick,
  testID,
}: {
  items: readonly { key: K; label: string }[];
  on: K;
  onPick: (key: K) => void;
  testID: string;
}) {
  return (
    <View style={styles.segments}>
      {items.map(({ key, label }) => {
        const lit = key === on;

        return (
          <Pressable
            key={key}
            onPress={() => onPick(key)}
            style={[styles.segment, lit && styles.segmentOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: lit }}
            accessibilityLabel={label}
            testID={`${testID}.${key}`}
          >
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
    minHeight: HEIGHT,
    borderRadius: HEIGHT / 2,
    padding: tokens.spaceXxs,
    gap: tokens.spaceHair,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    minHeight: HEIGHT - 8,
    borderRadius: (HEIGHT - 8) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceMd,
  },
  segmentOn: {
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: 1,
  },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
});
