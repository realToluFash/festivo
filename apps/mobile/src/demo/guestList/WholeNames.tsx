import { type ComponentProps, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';

import { CappedWholeWords, useWholeWords } from '../../components/Title.tsx';
import { titleWithInkRoom } from '../../components/titleWidth.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useMarkSize, useTextScale } from '../overviewStages/StageMarks.tsx';
import { headingRoom, oneLine } from './wholeNamesRules.ts';

const HEADING = 18;
const COUNT = 16;
const LIST_HEADING = 20;
const LIST_COUNT = 17;
const DOT_ROOM = 0.6;

/** Someone's name. From the accessibility sizes on, one with a word wider than its room is drawn smaller, never broken. */
export function NameWords({
  size,
  weight = 'regular',
  beside = 0,
  children,
}: {
  size: number;
  weight?: ComponentProps<typeof Words>['weight'];
  /** What stands in the line after the name. */
  beside?: number;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const past = beside > 0 ? { paddingRight: beside } : undefined;

  if (!atAccessibilitySizes(fontScale))
    return (
      <View style={past}>
        <Words size={size} weight={weight}>
          {children}
        </Words>
      </View>
    );

  return (
    <View style={past} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <CappedWholeWords
        size={size}
        weight={weight}
        line={1.3}
        room={Math.max(0, width - beside)}
        breakAfterHyphens
        accessible={false}
        style={{ color: tokens.colorInk }}
      >
        {titleWithInkRoom(children, Platform.OS)}
      </CappedWholeWords>
    </View>
  );
}

/** Words in a button or a heading as wide as they are: its room is read from where they first wrap, as a room of their own width would only shrink. */
export function FittedWords({
  size,
  weight = 'semibold',
  tracking = 0,
  ink = tokens.colorInk,
  children,
}: {
  size: number;
  weight?: 'regular' | 'semibold' | 'bold';
  tracking?: number;
  ink?: string;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const style = { flexShrink: 1, minWidth: 0 };

  if (!atAccessibilitySizes(fontScale))
    return (
      <Words
        size={size}
        line={1.25}
        weight={weight}
        tracking={tracking}
        ink={ink}
        figures
        style={style}
      >
        {children}
      </Words>
    );

  return (
    <CappedWholeWords
      size={size}
      weight={weight}
      line={1.25}
      breakAfterHyphens
      accessible={false}
      style={[{ color: ink, fontVariant: ['tabular-nums'], letterSpacing: size * tracking }, style]}
    >
      {children}
    </CappedWholeWords>
  );
}

/** A heading with its count beside it. Where the count goes to the next line its dot is left out, as `DottedParts` leaves it. */
export function CountedWords({ word, count }: { word: string; count: string }) {
  const gap = Math.round(LIST_COUNT * DOT_ROOM * Math.max(1, useTextScale()));
  const figures = { size: LIST_COUNT, line: 1.25, ink: tokens.colorInkSecondary, figures: true };

  return (
    <View style={styles.clipped}>
      <View style={[styles.wrapped, { marginLeft: -gap }]}>
        <View style={[styles.part, { paddingLeft: gap }]}>
          <FittedWords size={LIST_HEADING} weight="bold" tracking={-0.01}>
            {word}
          </FittedWords>
        </View>
        <View style={[styles.part, { paddingLeft: gap }]}>
          <Words {...figures} style={[styles.dot, { width: gap }]}>
            ·
          </Words>
          <Words {...figures}>{count}</Words>
        </View>
      </View>
    </View>
  );
}

/** The bar's heading takes one line with its count (board 60), so the two step down together where they are wider than the bar. */
export function PinnedWords({
  word,
  count,
  bar,
}: {
  word: string;
  count: string;
  /** How wide the bar is, or 0 until it is laid out. */
  bar: number;
}) {
  const { fontScale } = useWindowDimensions();
  const mark = useMarkSize(20);
  const { measure, drawn, drawnAtStart } = useWholeWords(
    HEADING,
    HEADING * fontScale,
    [oneLine(`${word} · ${count}`)],
    { weight: 'bold', room: headingRoom(bar, mark) },
  );
  const at = (size: number) =>
    drawnAtStart ? { size } : { size: (size * drawn) / HEADING, allowFontScaling: false };

  return (
    <>
      {measure}
      <Words {...at(HEADING)} line={1.25} weight="bold" tracking={-0.01}>
        {word}
      </Words>
      <Words {...at(COUNT)} line={1.25} ink={tokens.colorInkSecondary} figures>
        {` · ${count}`}
      </Words>
    </>
  );
}

const styles = StyleSheet.create({
  clipped: { flexShrink: 1, overflow: 'hidden' },
  wrapped: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  part: { maxWidth: '100%' },
  dot: { position: 'absolute', left: 0, top: 0, textAlign: 'center' },
});
