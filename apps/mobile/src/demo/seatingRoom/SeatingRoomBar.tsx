import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PillWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useStepsAsideForKeys } from '../underKeys.ts';
import { type Bar, type BarPress, pressWaits, pressWords } from './seatingRoomBar.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { tied } from './seatingRoomWords.ts';
import { usePassing } from './usePassing.ts';

/** What takes room from the list keeps to twice its size, or on a small phone it would leave no table in sight. */
export const TWICE = 2;
const CLEAR_BY = 12;

/** What a result covers, so the last row can be scrolled clear of it. Kept once it has gone, or the list would jump. */
export function useResultRoom(tall: number | null): number {
  const [known, setKnown] = useState(tall);
  if (tall != null && tall !== known) setKnown(tall);

  return known == null ? 0 : known + CLEAR_BY;
}

interface BodyProps {
  bar: Bar;
  /** Nothing can be sent: a save is on its way, or there is no connection. */
  busy: boolean;
  /** A save on its way cannot be called back, so Cancel waits for its answer too. */
  saving: boolean;
  /** `by` is the button of what opens a sheet, for focus to come back to. */
  onPress: (press: BarPress, by: ViewInstance | null) => void;
  onTall: (height: number) => void;
}

function Body({ bar, busy, saving, onPress, onTall }: BodyProps) {
  const { t } = useSpeech();
  const { words, detail, presses } = bar;
  const several = detail == null && presses.length > 1;
  const under = useStacked() || detail != null || several;
  const needs = useRef<ViewInstance>(null);
  const waits = (press: BarPress) => pressWaits(press, { busy, saving });
  useReadOut([words, detail].filter((part) => part != null).join(' '));

  return (
    <View
      style={[
        styles.bar,
        under && styles.barUnder,
        several && styles.barSeveral,
        presses.length === 0 && (under ? styles.barAloneUnder : styles.barAlone),
      ]}
      onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
      testID="demo.seatingRoom.bar"
    >
      <View style={[styles.words, under && styles.wordsUnder]}>
        <Words
          size={15}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          accessible
          accessibilityRole={presses.includes('retry') ? 'alert' : undefined}
          maxFontSizeMultiplier={TWICE}
        >
          {tied(words)}
        </Words>
        {detail != null && (
          <Words size={14} ink={DETAIL_INK} accessible maxFontSizeMultiplier={TWICE}>
            {tied(detail)}
          </Words>
        )}
      </View>
      {presses.length > 0 && (
        <View style={[styles.presses, under && styles.pressesUnder]}>
          {presses.map((press) => (
            <Pressable
              key={press}
              ref={press === 'needs' ? needs : null}
              onPress={() => onPress(press, press === 'needs' ? needs.current : null)}
              disabled={waits(press)}
              style={({ pressed }) => [styles.target, (pressed || waits(press)) && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={pressWords(t, press)}
              accessibilityState={{ disabled: waits(press) }}
              testID={`demo.seatingRoom.bar.${press}`}
            >
              <View style={styles.press}>
                <PillWords
                  size={14}
                  line={1.2}
                  weight="semibold"
                  ink={tokens.colorInkOnDark}
                  maxFontSizeMultiplier={TWICE}
                >
                  {pressWords(t, press)}
                </PillWords>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** In a space of its own over the tabs or a sheet's foot, so no row's button can come to rest under it. */
export function StayingBar({ bottom, ...body }: BodyProps & { bottom: number }) {
  const aside = useStepsAsideForKeys();

  return (
    <View style={[styles.space, { paddingBottom: bottom }, aside && styles.aside]}>
      <Body {...body} />
    </View>
  );
}

/** Over the tabs, or over a sheet's foot. */
export function PassingBar({
  bottom,
  onGone,
  ...body
}: BodyProps & { bottom: number; onGone: () => void }) {
  const { style, touches } = usePassing(onGone);

  return (
    <Animated.View style={[styles.floats, { bottom }, style]} {...touches}>
      <Body {...body} />
    </Animated.View>
  );
}

export const DETAIL_INK = 'rgba(255,255,255,0.86)';

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  space: { paddingTop: 8, paddingHorizontal: 16 },
  floats: { position: 'absolute', left: 16, right: 16 },
  aside: { display: 'none' },
  bar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
    paddingLeft: 16,
    paddingRight: 6,
    borderRadius: 16,
    backgroundColor: tokens.colorInk,
    boxShadow: BOARD.shadowCard,
  },
  barUnder: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingTop: 12 },
  barSeveral: { gap: 4 },
  barAlone: { paddingRight: 16 },
  barAloneUnder: { paddingRight: 16, paddingBottom: 12 },
  words: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 4 },
  wordsUnder: { flex: 0, paddingVertical: 0, paddingRight: 10 },
  presses: { flexShrink: 0, flexDirection: 'row' },
  pressesUnder: { flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  target: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  press: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
});
