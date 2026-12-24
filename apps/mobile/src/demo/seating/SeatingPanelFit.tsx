import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { OnOffSwitch } from '../../components/OnOffSwitch.tsx';
import { Text } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { breakableName } from '../../kit/nameBreaks.ts';
import { onePerLine } from '../../kit/seatingListColumns.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Tab } from './SeatingModel.ts';
import { Segments, useSeatingFrameWords } from './SeatingParts.tsx';
import { VIEWS_HEIGHT } from './SeatingTokens.ts';
import { halvesHold, stateBeside } from './seatingWordRoom.ts';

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
export function ArrangeSwitch({ on, onPick }: { on: Tab; onPick: (tab: Tab) => void }) {
  const words = useSeatingFrameWords();
  const [track, setTrack] = useWidth();
  const [word, setWord] = useWidth();

  return (
    <View onLayout={(event) => setTrack(widthOf(event))}>
      <WidestWord labels={[words.arrange, words.seat]} size={SWITCH_SIZE} onWidth={setWord} />
      <Segments
        items={[
          { key: 'Arrange', label: words.arrange },
          { key: 'Seat', label: words.seat },
        ]}
        on={on}
        onPick={onPick}
        height={VIEWS_HEIGHT}
        stacked={!halvesHold(track, word)}
        testID="seating.tab"
      />
    </View>
  );
}

/** Snap to grid with its On or Off beside it, and on the row under it once the label would split a word. The wider of the two states decides, so a tap never moves the switch (sc-205642). */
export function SnapRow({
  on,
  disabled,
  onChange,
}: {
  on: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  const words = useSeatingFrameWords();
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

const styles = StyleSheet.create({
  row: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  under: { flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spaceSm },
  label: { flex: 1, minWidth: 0 },
});
