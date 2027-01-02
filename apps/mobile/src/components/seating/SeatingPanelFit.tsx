import { type ReactNode, useContext, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { breakableName } from '../../kit/nameBreaks.ts';
import { onePerLine } from '../../kit/seatingListColumns.ts';
import { SELECT_SIZE, selectsHold } from '../../kit/seatingValueRoom.ts';
import { halvesHold, stateBeside } from '../../kit/seatingWordRoom.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { Text, TitleCap } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';
import { SEATING_SEGMENTS_MIN_HEIGHT, SeatingSegments } from './SeatingSegments.tsx';

const SWITCH_SIZE = 14;
const SNAP_SIZE = 15;

/** A width as last laid out, 0 before. A change of a point or less is rounding, and is dropped so a control never swings between two layouts. */
function useWidth(): [number, (width: number) => void] {
  const [width, setWidth] = useState(0);

  return [width, (next) => setWidth((now) => (Math.abs(now - next) <= 1 ? now : next))];
}

const widthOf = (event: LayoutChangeEvent) => event.nativeEvent.layout.width;

function WidestWord({
  labels,
  size,
  onWidth,
}: {
  labels: readonly string[];
  size: number;
  onWidth: (width: number) => void;
}): ReactNode {
  return (
    <MeasuredWords
      words={[onePerLine(labels)]}
      size={size}
      weight="semibold"
      onWidth={(_, width) => onWidth(width)}
    />
  );
}

/** Arrange and Seat in equal halves, one above the other once a half would split either word (sc-205642). */
export function ArrangeSwitch<K extends string>({
  tabs,
  on,
  onPick,
}: {
  tabs: readonly { key: K; label: string }[];
  on: K;
  onPick: (tab: K) => void;
}) {
  const [track, setTrack] = useWidth();
  const [word, setWord] = useWidth();

  return (
    <View onLayout={(event) => setTrack(widthOf(event))}>
      <WidestWord labels={tabs.map(({ label }) => label)} size={SWITCH_SIZE} onWidth={setWord} />
      <SeatingSegments
        items={tabs}
        on={on}
        onPick={onPick}
        radius={SEATING_SEGMENTS_MIN_HEIGHT / 2}
        stacked={!halvesHold(track, word)}
        testID="seating.tab"
      />
    </View>
  );
}

/** Snap to grid with its On or Off beside it, and on the row under it once the label would split a word. The wider of the two states decides, so a tap never moves the switch (sc-205642). */
export function SnapRow({
  words,
  on,
  disabled,
  onChange,
}: {
  words: { snap: string; on: string; off: string };
  on: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const [row, setRow] = useWidth();
  const [word, setWord] = useWidth();
  const [state, setState] = useWidth();
  const beside = stateBeside(row, word, state);

  return (
    <View
      style={[styles.row, !beside && styles.under]}
      onLayout={(event) => setRow(widthOf(event))}
    >
      <WidestWord labels={[words.snap]} size={SNAP_SIZE} onWidth={setWord} />
      <WidestWord labels={[words.on, words.off]} size={tokens.typeButton.size} onWidth={setState} />
      <Text size={SNAP_SIZE} weight="semibold" style={beside && styles.label}>
        {breakableName(words.snap)}
      </Text>
      <OnOffSwitch
        on={on}
        words={{ on: words.on, off: words.off }}
        label={words.snap}
        disabled={disabled}
        onChange={onChange}
        testID="seating.snap"
      />
    </View>
  );
}

/** Two fields on one row while each select's value fits there whole, and one above the other once a word of either would split (sc-207371). */
export function SelectPair({
  values,
  first,
  second,
}: {
  values: readonly string[];
  first: ReactNode;
  second: ReactNode;
}) {
  const [row, setRow] = useWidth();
  const [word, setWord] = useWidth();
  const cap = useContext(TitleCap);
  const beside = selectsHold(row, word);

  return (
    <View style={beside ? styles.pair : styles.stack} onLayout={(event) => setRow(widthOf(event))}>
      <MeasuredWords
        words={[onePerLine(values)]}
        size={SELECT_SIZE}
        weight="medium"
        maxFontSizeMultiplier={cap == null ? undefined : capUnderTitle(cap, SELECT_SIZE)}
        onWidth={(_, width) => setWord(width)}
      />
      <View style={beside && styles.label}>{first}</View>
      <View style={beside && styles.label}>{second}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: tokens.spaceMd, alignItems: 'flex-start' },
  stack: { gap: 14 },
  row: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  under: { flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spaceSm },
  label: { flex: 1, minWidth: 0 },
});
