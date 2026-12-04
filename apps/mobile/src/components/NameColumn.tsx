import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';

import { nameColumnMin, namePieces } from '../layout/nameColumn.ts';
import { MeasuredWords } from './Title.tsx';

/** One line the column may hold: its text, its size, and what sits before it on that line (a glyph and its gap). */
export type NameLine = { text: string; size: number; lead?: number };

/** A name column never narrower than the widest word any of its lines holds (nor NAME_MIN), and never wider than its row, so what sits beside the name wraps under it rather than a word breaking (sc-125245). */
export function useNameColumn(lines: readonly NameLine[]): {
  measure: ReactNode;
  minWidth: number;
  onRow: (event: LayoutChangeEvent) => void;
} {
  const [row, setRow] = useState(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const keyOf = (line: NameLine, word: string) => `${line.size}|${word}`;
  const words = lines.flatMap((line) =>
    namePieces(line.text, Platform.OS).map(
      (word) => (line.lead ?? 0) + (widths[keyOf(line, word)] ?? 0),
    ),
  );

  return {
    measure: lines.map((line) => (
      <MeasuredWords
        key={`${line.size}|${line.text}`}
        words={namePieces(line.text, Platform.OS)}
        size={line.size}
        weight="semibold"
        onWidth={(word, width) => {
          const key = keyOf(line, word);
          const whole = Math.ceil(width);
          setWidths((now) => (now[key] === whole ? now : { ...now, [key]: whole }));
        }}
      />
    )),
    minWidth: nameColumnMin(row, words),
    onRow: (event) => setRow(event.nativeEvent.layout.width),
  };
}
