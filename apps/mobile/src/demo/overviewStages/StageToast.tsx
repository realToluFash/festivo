import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words } from './StageMarks.tsx';
import { BOARD } from './overviewStagesTokens.ts';

const TICK_MS = 250;

/** components/Toast.tsx's rules under the boards' drawing: a change to that toast's entrance, lifetime or hold belongs here too. */
export function StageToast({
  words,
  onUndo,
  onClose,
  bottom,
}: {
  words: string;
  onUndo: () => void;
  onClose: () => void;
  bottom: number;
}) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(tokens.motionRise));
  const held = useRef(false);
  const close = useRef(onClose);

  useReadOut(words);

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
  }, []);

  return (
    <Animated.View
      style={[styles.toast, { bottom, opacity: shown, transform: [{ translateY: rise }] }]}
      onTouchStart={() => {
        held.current = true;
      }}
      onTouchEnd={() => {
        held.current = false;
      }}
      testID="demo.overviewStages.toast"
    >
      <View style={styles.tick}>
        <Glyph name="tick" size={11} ink={tokens.colorInkOnDark} weight={3.2} />
      </View>
      <Words
        size={15}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        style={styles.words}
      >
        {words}
      </Words>
      <Pressable
        onPress={() => {
          onUndo();
          onClose();
        }}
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
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Close"
        testID="demo.overviewStages.toast.close"
      >
        <Glyph name="x" size={16} ink={tokens.colorInkOnDark} weight={2.4} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  words: { flex: 1, minWidth: 0, paddingVertical: 10 },
  undoTarget: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  undo: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 16,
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
