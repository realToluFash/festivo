import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import {
  SEAT_SMALL_LINE_HEIGHT,
  SEAT_SMALL_TEXT_SIZE,
} from '../../components/assistant/SeatRowHeading.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { GrownWords } from '../../components/Title.tsx';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';

/** The product's SeatReceipt, its message wrapping whole words from AX1 and stepping down alone while its widest word is wider than its line, never under its size (sc-147449). */
export function SeatReceiptWords({
  words,
  undoLabel,
  onUndo,
  off,
  testID,
}: {
  words: string;
  undoLabel: string;
  onUndo: (() => void) | null;
  off: boolean;
  testID: string;
}) {
  const stacked = useAccessibilitySizes();
  const [room, setRoom] = useState(0);

  return (
    <View style={[styles.receipt, stacked && styles.stacked]} testID={testID}>
      <View style={[styles.message, stacked ? styles.firstLine : styles.grow]}>
        <Glyph name="tick" size={16} ink={tokens.colorInk} weight={2.4} />
        <View style={styles.grow} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
          <GrownWords size={SEAT_SMALL_TEXT_SIZE} weight="semibold" style={styles.text} room={room}>
            {words}
          </GrownWords>
        </View>
      </View>
      {onUndo != null && (
        <TextAction label={undoLabel} off={off} onPress={onUndo} testID="seat.undo" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  receipt: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  message: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    alignSelf: 'stretch',
  },
  firstLine: { alignItems: 'flex-start' },
  grow: { flex: 1, minWidth: 0 },
  text: { lineHeight: SEAT_SMALL_LINE_HEIGHT, color: tokens.colorInk },
});
