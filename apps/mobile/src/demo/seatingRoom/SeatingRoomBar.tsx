import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PillWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useStepsAsideForKeys } from '../underKeys.ts';
import { type Bar, type BarPress, PRESS_WORDS } from './seatingRoomBar.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { tied } from './seatingRoomWords.ts';

/** What takes room from the list keeps to twice its size, or on a small phone it would leave no table in sight. */
export const TWICE = 2;
const TICK_MS = 250;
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
  onPress: (press: BarPress) => void;
  onTall: (height: number) => void;
}

function Body({ bar, busy, saving, onPress, onTall }: BodyProps) {
  const { t } = useSpeech();
  const { words, detail, presses } = bar;
  const under = useStacked() || detail != null;
  const waits = (press: BarPress) => (press === 'cancel' ? saving : busy);
  useReadOut([words, detail].filter((part) => part != null).join(' '));

  return (
    <View
      style={[
        styles.bar,
        under && styles.barUnder,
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
              onPress={() => onPress(press)}
              disabled={waits(press)}
              style={({ pressed }) => [styles.target, (pressed || waits(press)) && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t(PRESS_WORDS[press])}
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
                  {t(PRESS_WORDS[press])}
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

/** Over the tabs, or over a sheet's foot. What just happened goes after ten seconds, unless it is held or a screen reader is on. */
export function PassingBar({
  bottom,
  onGone,
  ...body
}: BodyProps & { bottom: number; onGone: () => void }) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(tokens.motionRise));
  const held = useRef(false);
  const gone = useRef(onGone);

  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);
  useEffect(() => {
    if (reduced) rise.setValue(0);
    const run = Animated.parallel([
      glide(shown, 1, tokens.motionBase),
      glide(rise, 0, tokens.motionBase),
    ]);
    run.start();

    return () => run.stop();
  }, [reduced, rise, shown]);
  useEffect(() => {
    let left = tokens.toastLifetime;
    let answered = false;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (on) held.current = true;
      })
      .finally(() => {
        answered = true;
      });
    const timer = setInterval(() => {
      if (!answered || held.current) return;
      left -= TICK_MS;
      if (left <= 0) gone.current();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, []);

  return (
    <Animated.View
      style={[styles.floats, { bottom, opacity: shown, transform: [{ translateY: rise }] }]}
      onTouchStart={() => {
        held.current = true;
      }}
      onTouchEnd={() => {
        held.current = false;
      }}
      onTouchCancel={() => {
        held.current = false;
      }}
    >
      <Body {...body} />
    </Animated.View>
  );
}

const DETAIL_INK = 'rgba(255,255,255,0.86)';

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
  barAlone: { paddingRight: 16 },
  barAloneUnder: { paddingRight: 16, paddingBottom: 12 },
  words: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 8 },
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
