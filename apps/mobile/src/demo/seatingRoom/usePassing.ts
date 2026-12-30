import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';

import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';

const TICK_MS = 250;

/** What just happened goes after ten seconds, unless it is held, a screen reader is on, or it stays. */
export function usePassing(onGone: () => void, stays = false) {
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
    if (stays) return undefined;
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
  }, [stays]);

  return {
    style: { opacity: shown, transform: [{ translateY: rise }] },
    touches: {
      onTouchStart: () => {
        held.current = true;
      },
      onTouchEnd: () => {
        held.current = false;
      },
      onTouchCancel: () => {
        held.current = false;
      },
    },
  };
}
