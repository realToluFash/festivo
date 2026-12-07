import { StyleSheet, View } from 'react-native';

import { CHIP_SPACE, chipPieces, chipSize } from '../layout/roleChip.ts';
import { wholeLineHeight } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';
import { useMeasuredAt } from './Title.tsx';

/** A line ends between words or right after a hyphen, never inside a word (sc-126524); only a piece too wide at 13 breaks. */
export function RoleChipWords({
  line,
  start,
  room,
  testID,
}: {
  line: string;
  start: number;
  room: number;
  testID?: string | undefined;
}) {
  const pieces = chipPieces(line);
  const { widths, measure } = useMeasuredAt(
    start,
    pieces.map(({ piece }) => piece),
  );
  const spaced = pieces.map(({ endsWord }, at) => endsWord && at < pieces.length - 1);
  const atStart = widths.map((width, at) => (width ?? 0) + (spaced[at] ? start * CHIP_SPACE : 0));
  const ready = room > 0 && widths.every((width) => width != null);
  const size = ready ? chipSize(start, Math.max(...atStart), room) : start;

  return (
    <>
      {measure}
      <View style={[styles.pieces, !ready && styles.waiting]} testID={testID}>
        {pieces.map(({ piece }, at) => (
          <Text
            key={`${at}|${piece}`}
            size={size}
            weight="semibold"
            allowFontScaling={false}
            accessible={false}
            style={[
              styles.white,
              { lineHeight: wholeLineHeight(size, size) },
              spaced[at] && { marginRight: size * CHIP_SPACE },
              ((atStart[at] ?? 0) * size) / start > room && styles.breaks,
            ]}
          >
            {piece}
          </Text>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  white: { color: tokens.colorInkOnDark },
  pieces: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, alignItems: 'baseline' },
  waiting: { opacity: 0 },
  breaks: { flexShrink: 1 },
});
