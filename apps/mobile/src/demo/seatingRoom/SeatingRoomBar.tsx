import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PillWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { type Bar, type BarPress, PRESS_WORDS } from './seatingRoomBar.ts';
import { useOverTabs } from './SeatingRoomFrame.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';

/** A prompt that stays keeps to twice its size, or on a small phone it would leave no table in sight to pick. */
const STAYS_MOST = 2;
const TICK_MS = 250;

interface BodyProps {
  bar: Bar;
  busy: boolean;
  onPress: (press: BarPress) => void;
}

function Body({ bar, busy, onPress }: BodyProps) {
  const { t } = useSpeech();
  const { words, detail, presses, stays } = bar;
  const under = useStacked() || detail != null;
  const most = stays ? { maxFontSizeMultiplier: STAYS_MOST } : {};
  useReadOut([words, detail].filter((part) => part != null).join(' '));

  return (
    <View style={[styles.bar, under && styles.barUnder]} testID="demo.seatingRoom.bar">
      <View style={[styles.words, under && styles.wordsUnder]}>
        <Words
          size={15}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          accessible
          accessibilityRole={presses.includes('retry') ? 'alert' : undefined}
          {...most}
        >
          {words}
        </Words>
        {detail != null && (
          <Words size={14} ink={DETAIL_INK} accessible {...most}>
            {detail}
          </Words>
        )}
      </View>
      {presses.length > 0 && (
        <View style={[styles.presses, under && styles.pressesUnder]}>
          {presses.map((press) => (
            <Pressable
              key={press}
              onPress={() => onPress(press)}
              disabled={busy && press !== 'cancel'}
              style={({ pressed }) => [
                styles.target,
                (pressed || (busy && press !== 'cancel')) && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={t(PRESS_WORDS[press])}
              accessibilityState={{ disabled: busy && press !== 'cancel' }}
              testID={`demo.seatingRoom.bar.${press}`}
            >
              <View style={styles.press}>
                <PillWords
                  size={14}
                  line={1.2}
                  weight="semibold"
                  ink={tokens.colorInkOnDark}
                  {...most}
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

/** In a space of its own over the tabs, so no row's button can come to rest under it. */
export function StayingBar(props: BodyProps) {
  return (
    <View style={[styles.space, { paddingBottom: useOverTabs() }]}>
      <Body {...props} />
    </View>
  );
}

/** Over the tabs, or over a sheet's foot. What just happened goes after ten seconds, unless it is held or a screen reader is on; what waits for an answer has no `onGone`. */
export function PassingBar({
  bottom,
  onGone,
  ...body
}: BodyProps & { bottom: number; onGone: (() => void) | null }) {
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
  const goes = onGone != null;
  useEffect(() => {
    if (!goes) return undefined;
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
      if (left <= 0) gone.current?.();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [goes]);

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
