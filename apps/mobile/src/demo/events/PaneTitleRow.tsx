import { type ReactNode, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { ReadsAloud } from '../../components/ReadOut.tsx';
import { actionsUnder } from '../../layout/titleFit.ts';
import { tokens } from '../../theme/tokens.ts';
import { PaneBell, usePaneAssistant } from './EventFrame.tsx';

const hidden = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** An area's title row the pane's bell ends, on an iPad on its side. With the assistant on, where the title, what sits beside it, Assistant and the bell cannot share one line, the bell stays beside the title and the rest goes to the row under it in the same order, Assistant last (sc-3983, Decided 13 Dec). What goes `beside` is drawn here more than once and moves between the two rows, so it is never said: the caller keeps its one ReadOut outside the row (WCAG 2.2 §4.1.3). */
export function PaneTitleRow({
  title,
  beside,
  gap,
  style,
  rowStyle,
  testID,
}: {
  title: ReactNode;
  beside: ReactNode;
  gap: number;
  /** The box the row takes in its parent: what fills a row's width, nothing in a column. */
  style?: StyleProp<ViewStyle>;
  rowStyle: StyleProp<ViewStyle>;
  testID: string;
}) {
  const pane = usePaneAssistant();
  const drawn = <ReadsAloud.Provider value={false}>{beside}</ReadsAloud.Provider>;
  const [room, setRoom] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const [besideWidth, setBesideWidth] = useState(0);
  const [assistantWidth, setAssistantWidth] = useState(0);
  const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
    set(Math.ceil(event.nativeEvent.layout.width));

  if (pane == null)
    return (
      <View style={[style, rowStyle]} testID={testID}>
        {title}
        {drawn}
        <PaneBell />
      </View>
    );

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
      <View style={styles.measure} {...hidden}>
        <View style={styles.natural} onLayout={widthOf(setTitleWidth)}>
          {title}
        </View>
        <View style={[rowStyle, styles.natural]} onLayout={widthOf(setBesideWidth)}>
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
