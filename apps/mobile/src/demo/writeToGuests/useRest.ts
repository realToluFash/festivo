import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';

import {
  watchFocusedField,
  watchFocusedFieldReshaped,
  watchFocusedFieldTyped,
} from '../../components/focusedField.ts';

const STILL_MS = 160;

/** What moved a page last. A screen reader or the page itself says nothing. */
export type Mover = 'typing' | 'hand' | null;

export interface Rests {
  /** Where a drag may be let go to. */
  stops: readonly number[];
  at: (y: number, by: Mover) => number;
}

/** Once nothing has moved a scroll for a moment and no finger is on it, takes it to where `rests` has it. */
export function useRest(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  rests: Rests | undefined,
) {
  const now = useRef(rests);
  const by = useRef<Mover>(null);
  const down = useRef({ touch: false, drag: false });
  const still = useRef<ReturnType<typeof setTimeout>>(undefined);

  useLayoutEffect(() => {
    now.current = rests;
  }, [rests]);
  const moved = useCallback(
    (mover?: Mover) => {
      if (mover != null && (mover === 'hand' || by.current !== 'hand')) by.current = mover;
      clearTimeout(still.current);
      still.current = setTimeout(() => {
        if (now.current == null || down.current.touch || down.current.drag) return;
        const y = now.current.at(offset.current, by.current);
        by.current = null;
        if (Math.abs(y - offset.current) > 1) scroll.current?.scrollTo({ y, animated: true });
      }, STILL_MS);
    },
    [scroll, offset],
  );
  useEffect(() => {
    const typed = () => {
      by.current = null;
      moved('typing');
    };
    const unwatch = [
      watchFocusedField(typed),
      watchFocusedFieldTyped(typed),
      watchFocusedFieldReshaped(() => moved('typing')),
    ];

    return () => {
      clearTimeout(still.current);
      unwatch.forEach((stop) => stop());
    };
  }, [moved]);
  const finger = (on: 'touch' | 'drag', isDown: boolean) => {
    down.current[on] = isDown;
    moved(on === 'drag' ? 'hand' : undefined);
  };

  return { moved, finger };
}
