import { type ReactNode, useContext, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { onePerLine } from '../../kit/seatingListColumns.ts';
import {
  CHAIR_SAYS_SIZE,
  type ChairLayout,
  type ChairWidths,
  SEAT_LABEL_SIZE,
  chairLayout,
} from '../../kit/seatingValueRoom.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Pill } from '../SettingsParts.tsx';
import { Text, TitleCap } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';

/** What an open table's chairs draw; an action is null where no chair has it. */
export interface ChairTexts {
  labels: readonly string[];
  says: readonly string[];
  seatHere: string | null;
  swap: string | null;
  beingMoved: string | null;
}

const NOT_DRAWN: ChairWidths = { room: 0, label: 0, word: 0, name: 0, action: 0 };

/** One layout for all of an open table's chairs, from their words at the size they draw at (sc-207371). `measure` goes in the view around the chairs, whose width `onRoom` reads. */
export function useChairLayout(texts: ChairTexts): {
  layout: ChairLayout | null;
  measure: ReactNode;
  onRoom: (event: LayoutChangeEvent) => void;
} {
  const cap = useContext(TitleCap);
  const [drawn, setDrawn] = useState(NOT_DRAWN);
  // A point or less narrower is rounding, and is dropped so the chairs never swing between two layouts.
  const keep = (key: keyof ChairWidths, width: number) =>
    setDrawn((now) =>
      width <= now[key] && now[key] - width <= 1 ? now : { ...now, [key]: width },
    );
  const { labels, says, seatHere, swap, beingMoved } = texts;
  const acts = seatHere != null || swap != null || beingMoved != null;
  const measured = [
    { key: 'label', size: SEAT_LABEL_SIZE, text: labels.join('\n') },
    { key: 'word', size: SEAT_LABEL_SIZE, text: onePerLine(labels) },
    { key: 'name', size: CHAIR_SAYS_SIZE, text: onePerLine(says) },
  ] as const;

  return {
    layout: chairLayout({ ...drawn, action: acts ? drawn.action : 0 }),
    onRoom: (event) => keep('room', event.nativeEvent.layout.width),
    measure: (
      <>
        {measured.map(({ key, size, text }) => (
          <MeasuredWords
            key={key}
            words={[text]}
            size={size}
            weight="semibold"
            style={key === 'name' ? undefined : styles.figures}
            // MeasuredWords leaves the title's cap out, and the List draws under it.
            maxFontSizeMultiplier={cap == null ? undefined : capUnderTitle(cap, size)}
            onWidth={(_, width) => keep(key, width)}
          />
        ))}
        {acts && (
          <View
            style={styles.measure}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View onLayout={(event) => keep('action', event.nativeEvent.layout.width)}>
              {seatHere != null && <Pill label={seatHere} full={false} height={tokens.sizeHit} />}
              {swap != null && (
                <Pill label={swap} kind="secondary" full={false} height={tokens.sizeHit} />
              )}
              {beingMoved != null && (
                <Text size={14} weight="medium" accessible={false}>
                  {beingMoved}
                </Text>
              )}
            </View>
          </View>
        )}
      </>
    ),
  };
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
  measure: { position: 'absolute', left: 0, right: 0, opacity: 0, alignItems: 'flex-start' },
});
