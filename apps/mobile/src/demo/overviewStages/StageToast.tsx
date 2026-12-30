import { useContext, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { WholeLine } from '../WholeLine.tsx';
import { AtFirstLine, Grown, JewelDisc, Words, useStacked } from './StageMarks.tsx';
import { BOARD } from './overviewStagesTokens.ts';

const TICK_MS = 250;
const SENTENCE_INSET = 10;
const SENTENCE = { size: 15, line: 1.35, weight: 'semibold', ink: tokens.colorInkOnDark } as const;

export const TOAST_WIDTH = 440;

/** components/Toast.tsx's rules under the boards' drawing: a change to that toast's entrance, lifetime or hold belongs here too. With no Undo it says an Undo was refused, under a warning's mark, unless `good`. */
export function StageToast({
  words,
  heard,
  closeSays = 'Close',
  good = false,
  onUndo,
  onClose,
  onHeight,
  bottom,
  wide,
}: {
  words: string;
  heard?: string;
  closeSays?: string;
  good?: boolean;
  onUndo: (() => void) | null;
  onClose: () => void;
  onHeight: (height: number) => void;
  bottom: number;
  wide: boolean;
}) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(tokens.motionRise));
  const held = useRef(false);
  const close = useRef(onClose);

  const stacked = useStacked();
  const { fontScale } = useWindowDimensions();
  const grown = useContext(Grown);
  const whole = stacked && grown <= 1;
  const [drawnAt, setDrawnAt] = useState<number | null>(null);
  const first = whole && drawnAt != null ? drawnAt / fontScale / grown : SENTENCE.size;

  useReadOut(heard ?? words);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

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
    let answered = false;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (on) held.current = true;
      })
      .finally(() => {
        answered = true;
      });
    let left = tokens.toastLifetime;
    const timer = setInterval(() => {
      if (!answered || held.current) return;
      left -= TICK_MS;
      if (left <= 0) close.current();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [words]);

  const buttons = (
    <>
      {onUndo != null && (
        <Pressable
          onPress={onUndo}
          style={({ pressed }) => [styles.undoTarget, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Undo"
          testID="demo.overviewStages.toast.undo"
        >
          <View style={styles.undo}>
            <Words size={15} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
              Undo
            </Words>
          </View>
        </Pressable>
      )}
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [
          styles.close,
          stacked && styles.closeAtEnd,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={closeSays}
        testID="demo.overviewStages.toast.close"
      >
        <Glyph name="x" size={16} ink={tokens.colorInkOnDark} weight={2.4} />
      </Pressable>
    </>
  );

  return (
    <Animated.View
      style={[
        styles.toast,
        wide ? styles.wide : styles.narrow,
        { bottom, opacity: shown, transform: [{ translateY: rise }] },
      ]}
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
      onTouchStart={() => {
        held.current = true;
      }}
      onTouchEnd={() => {
        held.current = false;
      }}
      testID="demo.overviewStages.toast"
    >
      <View style={[styles.said, stacked && styles.saidStacked]}>
        <AtFirstLine
          on={stacked}
          words={first}
          line={SENTENCE.line}
          mark={20}
          inset={SENTENCE_INSET}
        >
          {onUndo == null && !good ? (
            <JewelDisc jewel="topaz" glyph="warn" size={20} glyphSize={12} weight={2.8} />
          ) : (
            <View style={styles.tick}>
              <Glyph name="tick" size={11} ink={tokens.colorInkOnDark} weight={3.2} />
            </View>
          )}
        </AtFirstLine>
        {whole ? (
          <View accessible accessibilityLabel={heard ?? words} style={styles.words}>
            <WholeLine
              {...SENTENCE}
              size={SENTENCE.size * grown}
              accessible={false}
              onDrawn={setDrawnAt}
            >
              {words}
            </WholeLine>
          </View>
        ) : (
          <Words {...SENTENCE} accessible accessibilityLabel={heard ?? words} style={styles.words}>
            {words}
          </Words>
        )}
        {!stacked && buttons}
      </View>
      {stacked && <View style={styles.under}>{buttons}</View>}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  narrow: { left: tokens.spaceXl, right: tokens.spaceXl },
  wide: { alignSelf: 'center', width: TOAST_WIDTH },
  toast: {
    position: 'absolute',
    paddingVertical: 1,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceHair,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInk,
    boxShadow: BOARD.shadowToast,
  },
  tick: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: tokens.colorAccent,
  },
  said: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  saidStacked: { alignItems: 'flex-start', paddingRight: tokens.spaceLg },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: -tokens.spaceXs,
    paddingBottom: tokens.spaceXs,
  },
  closeAtEnd: { marginLeft: 'auto' },
  words: { flex: 1, minWidth: 0, paddingVertical: SENTENCE_INSET },
  undoTarget: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  undo: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    backgroundColor: BOARD.colorToastPill,
  },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: tokens.opacityPressed },
});
