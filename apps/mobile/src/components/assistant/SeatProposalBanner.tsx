import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { ChairMark } from '../seating/SeatingMarks.tsx';
import { SEAT_SMALL_LINE_HEIGHT, SEAT_SMALL_TEXT_SIZE } from './SeatRowHeading.tsx';

export function SeatProposalBanner({ words }: { words: string }) {
  return (
    <View style={styles.banner} testID="seat.banner">
      <ChairMark state="proposed" side={18} />
      <Text size={SEAT_SMALL_TEXT_SIZE} weight="semibold" style={styles.words}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorAttention,
    backgroundColor: tokens.colorAttentionWash,
  },
  words: {
    flex: 1,
    minWidth: 0,
    lineHeight: SEAT_SMALL_LINE_HEIGHT,
    color: tokens.colorInk,
  },
});
