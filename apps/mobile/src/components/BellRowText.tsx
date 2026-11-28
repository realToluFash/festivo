import { type ReactNode, useEffect, useState } from 'react';
import { type StyleProp, StyleSheet, type TextStyle, useWindowDimensions } from 'react-native';

import { atAccessibilitySizes, piecesIn } from '../layout/textSize.ts';
import { rowTextSize, rowTextStart } from './bellRowsRules.ts';
import { Text } from './Text.tsx';
import { MeasuredWords } from './Title.tsx';

/** One of a bell row's texts, breaking only between its words and all of it one size (sc-102956): it grows with the text size, no larger than `cap`, and steps down only for its widest word, never under `size`. A word wider than `room` even at `size` breaks at the line's end. */
export function BellRowText({
  text,
  size,
  cap = Number.POSITIVE_INFINITY,
  room,
  wait = false,
  weight,
  line,
  style,
  onDrawn,
  testID,
}: {
  text: string;
  size: number;
  cap?: number;
  room: number;
  wait?: boolean;
  weight: 'medium' | 'semibold' | 'bold';
  line: number;
  style?: StyleProp<TextStyle>;
  onDrawn?: (size: number) => void;
  testID?: string;
}): ReactNode {
  const { fontScale } = useWindowDimensions();
  const start = rowTextStart(size, fontScale, cap);
  const key = `${start}|${weight}|${text}`;
  const pieces = piecesIn([text]);
  const [measured, setMeasured] = useState<{ key: string; widths: Record<string, number> }>({
    key: '',
    widths: {},
  });
  const widths = measured.key === key ? measured.widths : {};
  const widest = pieces.every((piece) => widths[piece] != null)
    ? Math.max(...pieces.map((piece) => widths[piece] ?? 0))
    : null;
  const known = !wait && widest != null && room > 0;
  // Below AX1 a text draws at its start at once and changes only where its widest word does not fit; from AX1 it waits, hidden, until fitted.
  const pending = atAccessibilitySizes(fontScale) && !known;
  const drawn = known ? rowTextSize(size, start, widest, room) : start;

  useEffect(() => {
    if (known) onDrawn?.(drawn);
  }, [known, drawn, onDrawn]);

  return (
    <>
      <MeasuredWords
        words={pieces}
        size={start}
        weight={weight}
        allowFontScaling={false}
        onWidth={(piece, width) =>
          setMeasured((now) => {
            const kept = now.key === key ? now.widths : {};

            return kept[piece] === width ? now : { key, widths: { ...kept, [piece]: width } };
          })
        }
      />
      <Text
        // A new size mounts a new Text, so iOS never draws one size in the box laid out for another (sc-69816).
        key={drawn}
        size={drawn}
        weight={weight}
        allowFontScaling={false}
        accessible={false}
        style={[{ lineHeight: Math.ceil(drawn * line) }, style, pending && styles.waiting]}
        testID={testID}
      >
        {text}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  waiting: { opacity: 0 },
});
