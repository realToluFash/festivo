import { type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { useMeasuredAt } from '../../components/Title.tsx';
import { fitWidest, wordsIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { PillWords, Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';

const KIND = {
  done: { jewel: 'emerald', glyph: 'tick' },
  heed: { jewel: 'topaz', glyph: 'warn' },
  fail: { jewel: 'ruby', glyph: 'x' },
} as const;

const TEXT = 15;
const LABEL = 14;
const SIDE = 16;
const SIDE_ABOVE = 9;
const BUTTON_SIDE = { first: 14, larger: 18 };
const LARGER_FROM = 2;
const MARK = 36;
const GAP = 12;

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
  onPress: () => void;
  onFocus?: () => void;
  testID: string;
}

/** A notice as long as it needs to be. Where a word is wider than the room beside the mark, the mark stands over the words and they have the whole width; only a line with a word wider than that is set smaller, so that no word breaks. */
export function FilledNotice({
  kind,
  title,
  lines,
  action,
  actionRef,
  place,
  titleRef,
  ref,
  testID,
}: {
  kind: keyof typeof KIND;
  title: string;
  lines: readonly NoticeLine[];
  action?: NoticeAction | undefined;
  actionRef?: Ref<ViewInstance>;
  /** Straight after the title, at the end, or at the end of the row while the text is not at an accessibility size. */
  place: 'leads' | 'ends' | 'beside';
  titleRef?: Ref<TextHandle>;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const { jewel, glyph } = KIND[kind];
  const stacked = useStacked();
  const scale = useTextScale();
  const [wide, setWide] = useState(0);
  const read = wordsIn([title, ...lines.map((line) => line.words)]);
  const pressed = action == null ? [] : wordsIn([action.label]);
  const { widths, measure } = useMeasuredAt(
    TEXT * scale,
    stacked ? [...read, ...pressed] : [],
    undefined,
    'bold',
  );
  const buttonSide = scale < LARGER_FROM ? BUTTON_SIDE.first : BUTTON_SIDE.larger;
  const longest = Math.max(
    0,
    ...widths.map((width = 0, at) =>
      at < read.length ? width : (width * LABEL) / TEXT + 2 * buttonSide,
    ),
  );
  const above = stacked && wide > 0 && longest > wide - 2 * SIDE - MARK - GAP;
  const sizeOf = (line: string) => {
    if (!above) return TEXT;
    const widest = wordsIn([line]).map((word) => widths[read.indexOf(word)] ?? 0);

    return fitWidest(TEXT, TEXT * scale, Math.max(0, ...widest), wide - 2 * SIDE_ABOVE) / scale;
  };
  const beside = place === 'beside' && !stacked;

  const button = action != null && (
    <Pressable
      ref={actionRef}
      onPress={action.busy ? undefined : action.onPress}
      onFocus={action.onFocus}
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
        {action.label}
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
      <View style={styles.mark}>
        <KitMark name={glyph} size={20} ink={tokens.colorInkOnDark} weight={2.4} />
      </View>
      <View style={above ? styles.under : styles.words}>
        <Words
          ref={titleRef ?? null}
          size={sizeOf(title)}
          line={1.35}
          weight="bold"
          ink={tokens.colorInkOnDark}
          figures
          accessible
          testID={`${testID}.title`}
        >
          {title}
        </Words>
        {place === 'leads' && button}
        {lines.map(({ words: line, as, ref: at }) => (
          <View
            key={line}
            ref={at}
            accessible={at != null}
            accessibilityLabel={at == null ? undefined : line}
            style={[styles.line, as != null && styles[as]]}
          >
            {as === 'point' && (
              <Words size={sizeOf(line)} line={1.4} weight="bold" ink={tokens.colorInkOnDark}>
                ·
              </Words>
            )}
            <Words
              size={sizeOf(line)}
              line={1.4}
              weight="medium"
              ink={tokens.colorInkOnDark}
              figures
              accessible={at == null}
              style={styles.grow}
            >
              {line}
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
