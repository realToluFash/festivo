import { type Ref, useContext, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { useDrawnWidths, useMeasuredAt } from '../../components/Title.tsx';
import { fitWidest, wordsIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import {
  Grown,
  PillWords,
  Words,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';

const KIND = {
  done: { jewel: 'emerald', glyph: 'tick' },
  heed: { jewel: 'topaz', glyph: 'warn' },
  fail: { jewel: 'ruby', glyph: 'x' },
  paused: { jewel: 'topaz', glyph: 'pause' },
  calledOff: { jewel: 'slate', glyph: 'slash' },
} as const;

const TEXT = 15;
const LABEL = 14;
const SIDE = 16;
const SIDE_ABOVE = 9;
const BUTTON_SIDE = { first: 14, larger: 18 };
const LARGER_FROM = 2;
const MARK = 36;
const GAP = 12;
/** A word as a line wraps it: a no-break space keeps its two sides one. */
const WORD = /[\S\u00a0\u2007\u202f]+/gu;
const READ_AS_ONE = { ...hiddenBehind(true), pointerEvents: 'none' } as const;

export interface NoticeLine {
  words: string;
  /** Set apart from what is over it, or one of a run with a dot before it. */
  as?: 'apart' | 'point';
  /** Where focus goes when it comes. */
  ref?: Ref<ViewInstance>;
}

export interface NoticeAction {
  label: string;
  /** Read out in place of the label, where that does not say whom it is for. */
  said?: string;
  /** Pressed, and waiting for its answer. */
  busy?: boolean;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  testID: string;
}

/** A notice as long as it needs to be. Where a word is wider than the room beside the mark, the mark stands over the words and they have the whole width; only a line with a word wider than that is set smaller, so that no word breaks, or keeps its size and breaks the word where it may. */
export function FilledNotice({
  kind,
  title,
  lines,
  action,
  actionRef,
  place,
  breaks,
  whole,
  wholeRef,
  titleRef,
  ref,
  testID,
}: {
  kind: keyof typeof KIND;
  title?: string;
  lines: readonly NoticeLine[];
  action?: NoticeAction | undefined;
  actionRef?: Ref<ViewInstance>;
  /** Straight after the title, at the end, or at the end of the row while the text is not at an accessibility size. */
  place: 'leads' | 'ends' | 'beside';
  /** A word wider than its line, with where it may break. */
  breaks?: (word: string) => string;
  /** All its words, where a screen reader meets them as one, beside its button. */
  whole?: string;
  wholeRef?: Ref<ViewInstance>;
  titleRef?: Ref<TextHandle>;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const { jewel, glyph } = KIND[kind];
  const stacked = useStacked();
  const scale = useTextScale();
  const grown = useContext(Grown);
  const [wide, setWide] = useState(0);
  const read = wordsIn([title ?? '', ...lines.map((line) => line.words)]);
  const pressed = action == null ? [] : wordsIn([action.label]);
  const { widths, measure } = useMeasuredAt(
    TEXT * scale,
    stacked ? [...read, ...pressed] : [],
    undefined,
    'bold',
  );
  const drawn = useDrawnWidths(
    stacked && breaks != null ? lines.map((line) => line.words) : [],
    TEXT * grown,
    TEXT * scale,
    { weight: 'medium' },
  );
  const buttonSide = scale < LARGER_FROM ? BUTTON_SIDE.first : BUTTON_SIDE.larger;
  const longest = Math.max(
    0,
    ...widths.map((width = 0, at) =>
      at < read.length ? width : (width * LABEL) / TEXT + 2 * buttonSide,
    ),
  );
  const above = stacked && wide > 0 && longest > wide - 2 * SIDE - MARK - GAP;
  const room = wide - 2 * SIDE_ABOVE;
  const boldOf = (word: string) => widths[[...read, ...pressed].indexOf(word)] ?? 0;
  const sizeOf = (line: string) => {
    if (!above || breaks != null) return TEXT;

    return fitWidest(TEXT, TEXT * scale, Math.max(0, ...wordsIn([line]).map(boldOf)), room) / scale;
  };
  const broken = (line: string, widthOf: (word: string) => number, within = room) =>
    above && breaks != null
      ? line.replace(WORD, (word) => (widthOf(word) > within ? breaks(word) : word))
      : line;
  const over = whole == null ? {} : READ_AS_ONE;
  const beside = place === 'beside' && !stacked;

  const button = action != null && (
    <Pressable
      ref={actionRef}
      onPressIn={action.onPressIn}
      onPressOut={action.onPressOut}
      onPress={action.busy ? undefined : action.onPress}
      onFocus={action.onFocus}
      onBlur={action.onBlur}
      style={({ pressed }) => [
        styles.action,
        stacked && [styles.round, { paddingHorizontal: buttonSide }],
        beside ? styles.besides : place === 'leads' ? styles.leads : styles.ends,
        action.busy && styles.busy,
        pressed && !action.busy && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={action.said ?? action.label}
      accessibilityState={{ disabled: action.busy === true, busy: action.busy === true }}
      testID={action.testID}
    >
      <PillWords size={LABEL} line={1.2} weight="semibold" ink={JEWELS[jewel][0]}>
        {broken(action.label, (word) => (boldOf(word) * LABEL) / TEXT, room - 2 * buttonSide)}
      </PillWords>
    </Pressable>
  );

  return (
    <View
      ref={ref}
      style={[
        styles.notice,
        jewelled(jewel, 24, 0.22),
        beside && styles.level,
        above && styles.above,
      ]}
      onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)}
      testID={testID}
    >
      {stacked && measure}
      {stacked && drawn.measure}
      {whole != null && (
        <View
          ref={wholeRef}
          style={StyleSheet.absoluteFill}
          accessible
          accessibilityLabel={whole}
          testID={`${testID}.whole`}
        />
      )}
      <View style={styles.mark}>
        <KitMark name={glyph} size={20} ink={tokens.colorInkOnDark} weight={2.4} />
      </View>
      <View style={above ? styles.under : styles.words}>
        {title != null && (
          <View {...over}>
            <Words
              ref={titleRef ?? null}
              size={sizeOf(title)}
              line={1.35}
              weight="bold"
              ink={tokens.colorInkOnDark}
              figures
              accessible={whole == null}
              testID={`${testID}.title`}
            >
              {broken(title, boldOf)}
            </Words>
          </View>
        )}
        {place === 'leads' && button}
        {lines.map(({ words: line, as, ref: at }) => (
          <View
            key={line}
            ref={at}
            accessible={at != null}
            accessibilityLabel={at == null ? undefined : line}
            style={[styles.line, as != null && styles[as]]}
            {...over}
          >
            {as === 'point' && (
              <Words size={sizeOf(line)} line={1.4} weight="bold" ink={tokens.colorInkOnDark}>
                ·
              </Words>
            )}
            <Words
              size={sizeOf(line)}
              line={1.4}
              weight={title == null ? 'semibold' : 'medium'}
              ink={tokens.colorInkOnDark}
              figures
              accessible={at == null && whole == null}
              style={styles.grow}
            >
              {broken(line, drawn.widest)}
            </Words>
          </View>
        ))}
        {place === 'ends' && button}
        {place === 'beside' && stacked && button}
      </View>
      {beside && button}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GAP,
    paddingVertical: 14,
    paddingHorizontal: SIDE,
    borderRadius: 18,
  },
  level: { alignItems: 'center' },
  above: { flexDirection: 'column', alignItems: 'stretch', paddingHorizontal: SIDE_ABOVE },
  mark: {
    width: MARK,
    height: MARK,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  words: { flex: 1, minWidth: 0, minHeight: MARK, justifyContent: 'center' },
  under: { minWidth: 0 },
  grow: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row' },
  apart: { paddingTop: 6 },
  point: { gap: 8 },
  action: {
    minHeight: 44,
    maxWidth: '100%',
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: SIDE,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  round: { borderRadius: 26 },
  besides: { alignSelf: 'center' },
  leads: { marginTop: 8, marginBottom: 10 },
  ends: { marginTop: 10 },
  busy: { opacity: 0.72 },
  pressed: { opacity: tokens.opacityPressed },
});
