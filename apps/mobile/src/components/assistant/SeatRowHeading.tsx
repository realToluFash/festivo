import { StyleSheet, View } from 'react-native';

import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ChairMark } from '../seating/SeatingMarks.tsx';
import { Text } from '../Text.tsx';

export const SEAT_SMALL_TEXT_SIZE = 14.5;
export const SEAT_SMALL_LINE_HEIGHT = Math.ceil(SEAT_SMALL_TEXT_SIZE * 1.4);

export function SeatRowHeading({
  name,
  countLabel,
  seated,
}: {
  name: string;
  countLabel: string;
  seated: boolean;
}) {
  const stacked = useAccessibilitySizes();
  const count = (
    <Text size={SEAT_SMALL_TEXT_SIZE} weight="semibold" style={styles.small}>
      {countLabel}
    </Text>
  );

  return (
    <View style={[styles.heading, stacked && styles.stacked]}>
      <Text
        size={16}
        weight="bold"
        accessibilityRole="header"
        style={[styles.title, !stacked && styles.grow]}
      >
        {name}
      </Text>
      {seated ? (
        <View style={styles.seated}>
          <Glyph name="tick" size={15} ink={tokens.colorInk} weight={2.6} />
          <View style={styles.shrink}>{count}</View>
        </View>
      ) : (
        count
      )}
    </View>
  );
}

export function SeatProposedStatus({ label }: { label: string }) {
  const stacked = useAccessibilitySizes();

  return (
    <View style={[styles.proposed, stacked && styles.stacked]}>
      <ChairMark state="proposed" side={16} />
      <Text size={SEAT_SMALL_TEXT_SIZE} weight="semibold" style={styles.small}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  small: { lineHeight: SEAT_SMALL_LINE_HEIGHT },
  title: { lineHeight: 17 * 1.3 },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  seated: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  proposed: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  shrink: { flexShrink: 1 },
});
