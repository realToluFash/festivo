import { formatEventDate, formatWallClock } from '@soirely/domain';
import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';

/** The date or time box of When it goes while Schedule waits (sc-219202): the size of the live box, greyed as Schedule is, and announced as unavailable. */
export function HeldMoment({
  label,
  mode,
  value,
  locale,
  width,
  testID,
}: {
  label: string;
  mode: 'date' | 'time';
  value: string;
  locale: string;
  width?: number;
  testID: string;
}) {
  const words =
    mode === 'time'
      ? formatWallClock(value, locale)
      : formatEventDate(`${value}T12:00:00Z`, 'UTC', locale);

  return (
    <View
      style={[styles.box, width == null ? styles.grow : { width }]}
      accessible
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      accessibilityLabel={`${label}, ${words}`}
      testID={testID}
    >
      <Text size={16} weight="medium" accessible={false} style={styles.words}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  box: {
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorNeutralFill,
  },
  words: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
});
