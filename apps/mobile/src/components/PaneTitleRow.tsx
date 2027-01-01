import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { actionsUnder } from '../layout/titleFit.ts';
import { titleSize as drawnSize } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { PaneBell, usePaneAssistant } from './BellButton.tsx';
import { ReadsAloud } from './ReadOut.tsx';
import { MeasuredWords } from './Title.tsx';

const hidden = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** An area's title row the pane's bell ends, as `/demo/assistant?state=titleSeating` and `titleBudget` draw it. With the assistant on, on an iPad on its side, where the title, what sits beside it, Assistant and the bell cannot share one line, the bell stays beside the title and the rest goes to the row under it in the same order, Assistant last (sc-3983, Decided 13 Dec). There `beside` is drawn twice and moves between the rows, so it is never said: the caller keeps its one ReadOut outside the row. */
export function PaneTitleRow({
  title,
  words,
  size,
  titleStyle,
  beside,
  gap,
  style,
  rowStyle,
  testID,
}: {
  title: ReactNode;
  /** The title's words and look, measured at its default size. */
  words: string;
  size: number;
  titleStyle?: StyleProp<TextStyle>;
  beside: ReactNode;
  gap: number;
  /** The box the row takes in its parent: what fills a row's width, nothing in a column. */
  style?: StyleProp<ViewStyle>;
  rowStyle: StyleProp<ViewStyle>;
  testID: string;
}) {
  const pane = usePaneAssistant();
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const [besideWidth, setBesideWidth] = useState(0);
  const [assistantWidth, setAssistantWidth] = useState(0);
  const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
    set(Math.ceil(event.nativeEvent.layout.width));
  const inPane = pane != null;
  const besideBox = useRef<ViewInstance>(null);

  // onLayout can come seconds after the frame it measured, and what is new beside the title would break it inside a word until then (sc-209795).
  useLayoutEffect(() => {
    const box = besideBox.current;
    if (box != null) setBesideWidth(Math.ceil(box.getBoundingClientRect().width));
  }, [beside, fontScale, inPane]);

  if (pane == null)
    return (
      <View style={[style, rowStyle]} testID={testID}>
        {title}
        {beside}
        <PaneBell />
      </View>
    );

  const drawn = <ReadsAloud.Provider value={false}>{beside}</ReadsAloud.Provider>;
  const under = actionsUnder({
    room,
    title: titleWidth,
    extra: beside == null || beside === false ? 0 : besideWidth,
    plus: 0,
    bell: tokens.sizeHit + tokens.spaceSm + assistantWidth,
    gap,
  });
  const assistant = <View onLayout={widthOf(setAssistantWidth)}>{pane.assistant}</View>;

  return (
    <View style={style} onLayout={widthOf(setRoom)} testID={testID}>
      <MeasuredWords
        words={[words]}
        size={size}
        weight="bold"
        style={titleStyle}
        maxFontSizeMultiplier={drawnSize(size, fontScale) / size}
        onWidth={(_, width) => setTitleWidth(Math.ceil(width))}
      />
      <View style={styles.measure} {...hidden}>
        <View ref={besideBox} style={[rowStyle, styles.natural]} onLayout={widthOf(setBesideWidth)}>
          {drawn}
        </View>
      </View>
      {under ? (
        <View style={styles.stack}>
          <View style={rowStyle}>
            {title}
            {pane.bell}
          </View>
          <View style={[rowStyle, styles.wrap]} testID={`${testID}.under`}>
            {drawn}
            {assistant}
          </View>
        </View>
      ) : (
        <View style={rowStyle}>
          {title}
          {drawn}
          <View style={styles.ends}>
            {assistant}
            {pane.bell}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', opacity: 0 },
  natural: { alignSelf: 'flex-start' },
  stack: { gap: tokens.spaceSm },
  wrap: { flexWrap: 'wrap', rowGap: tokens.spaceSm },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
});
