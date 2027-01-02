import { type ReactNode, useContext, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
} from 'react-native';

import { LIST_GAP, LIST_SHARES, listColumns, onePerLine } from '../../kit/seatingListColumns.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Pill } from '../SettingsParts.tsx';
import { TitleCap } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';

export const LIST_TILE = 32;

export interface ListTexts {
  /** Name, Section, Seats and Seated. */
  headings: readonly [string, string, string, string];
  names: readonly string[];
  shapes: readonly string[];
  sections: readonly string[];
  counts: readonly string[];
  seated: readonly string[];
  /** The rows' Seat here, or null where no row has one. */
  pill: string | null;
}

interface ListLook {
  key: string;
  size: number;
  weight: 'medium' | 'semibold';
  style?: StyleProp<TextStyle>;
  texts: readonly string[];
}

/** The List's columns, each at least its widest word at the size it draws at, and Name on a line of its own where the four do not fit (sc-204943). `measure` goes in the header, whose width `onRoom` reads. */
export function useListColumns(texts: ListTexts): {
  under: boolean;
  cell: (column: number) => { flex: number | undefined } | { width: number | undefined };
  measure: ReactNode;
  onRoom: (event: LayoutChangeEvent) => void;
} {
  const cap = useContext(TitleCap);
  const [drawn, setDrawn] = useState<Readonly<Record<string, number>>>({});
  // A change of a point or less is rounding, and is dropped so the columns never swing between two layouts.
  const keep = (key: string, width: number) =>
    setDrawn((now) => (Math.abs((now[key] ?? 0) - width) <= 1 ? now : { ...now, [key]: width }));
  const [name, section, seats, seated] = texts.headings;
  const heading = { size: 12.5, weight: 'semibold' } as const;
  const looks = {
    name: [
      { ...heading, key: 'name', texts: [name] },
      { key: 'names', size: 15, weight: 'semibold', texts: texts.names },
      { key: 'shapes', size: 12.5, weight: 'medium', texts: texts.shapes },
    ],
    section: [
      { ...heading, key: 'section', texts: [section] },
      { key: 'sections', size: 14, weight: 'medium', texts: texts.sections },
    ],
    seats: [
      { ...heading, key: 'seats', texts: [seats] },
      {
        key: 'counts',
        size: 14.5,
        weight: 'semibold',
        style: styles.figures,
        texts: texts.counts,
      },
    ],
    seated: [
      { ...heading, key: 'seated', texts: [seated] },
      { key: 'guests', size: 14, weight: 'medium', texts: texts.seated },
    ],
  } satisfies Record<string, readonly ListLook[]>;
  const widest = (column: readonly ListLook[]) => {
    const each = column.filter((look) => look.texts.length > 0).map(({ key }) => drawn[key] ?? 0);
    return each.includes(0) ? 0 : Math.max(...each);
  };
  const names = widest(looks.name);
  const columns = listColumns({
    room: drawn.room ?? 0,
    name: names === 0 ? 0 : names + LIST_TILE + tokens.spaceMd,
    section: widest(looks.section),
    seats: widest(looks.seats),
    seated: widest(looks.seated),
    pill: texts.pill == null ? 0 : (drawn.pill ?? 0),
  });
  const under = columns?.under === true;

  return {
    under,
    cell: (column) =>
      columns == null
        ? { flex: LIST_SHARES[column] }
        : { width: columns.widths[under ? column - 1 : column] },
    onRoom: (event) => keep('room', event.nativeEvent.layout.width),
    measure: (
      <>
        {Object.values<readonly ListLook[]>(looks)
          .flat()
          .filter((look) => look.texts.length > 0)
          .map(({ key, texts: words, size, ...look }) => (
            <MeasuredWords
              key={key}
              words={[onePerLine(words)]}
              size={size}
              {...look}
              // MeasuredWords leaves the title's cap out, and the List draws under it.
              maxFontSizeMultiplier={cap == null ? undefined : capUnderTitle(cap, size)}
              onWidth={(_, width) => keep(key, width)}
            />
          ))}
        {texts.pill != null && (
          <View
            style={styles.measure}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View onLayout={(event) => keep('pill', event.nativeEvent.layout.width)}>
              <Pill label={texts.pill} full={false} height={tokens.sizeHit} />
            </View>
          </View>
        )}
      </>
    ),
  };
}

/** Section, Seats and Seated: beside Name, or a line of their own under it. */
export function ListCells({ under, children }: { under: boolean; children: ReactNode }) {
  return under ? <View style={styles.cells}>{children}</View> : children;
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
  measure: { position: 'absolute', left: 0, right: 0, opacity: 0, alignItems: 'flex-start' },
  cells: { flexDirection: 'row', alignItems: 'flex-start', gap: LIST_GAP },
});
