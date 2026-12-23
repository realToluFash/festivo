import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { revealBy } from '../../kit/seatingListOpen.ts';
import { keyboardTopNow } from '../keyboardWatch.ts';
import { useWindowOrigin } from '../Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';

export type Reveal = (view: ViewInstance | null, line: ViewInstance | null) => void;

/** Scrolls the List, or the iPad's panel (upright at the accessibility sizes, its page), just far enough to show what a tap opened under a row, never past the line tapped (sc-138425, #145123). */
export const RevealContext = createContext<Reveal>(() => undefined);

export function Revealed({
  children,
  line,
  testID,
}: {
  children: ReactNode;
  line: RefObject<ViewInstance | null>;
  testID?: string;
}) {
  const reveal = useContext(RevealContext);
  const view = useRef<ViewInstance>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => reveal(view.current, line.current));
    return () => cancelAnimationFrame(frame);
  }, [reveal, line]);
  return (
    <View ref={view} testID={testID}>
      {children}
    </View>
  );
}

/** What a scroll view needs to reveal: its ref, its offset as its onScroll keeps it, and the reveal its context carries; `top` is what floats over its first lines, and the keys, while up, are its foot. */
export function useReveal(top: number) {
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const reduced = useReducedMotion();
  const origin = useWindowOrigin();
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);
  const reveal = useCallback<Reveal>(
    (view, line) => {
      const pane = scroller.current;
      if (view == null || line == null || pane == null) return;
      pane.measureInWindow((_x, paneY, _w, paneH) => {
        line.measureInWindow((_lx, lineY) => {
          view.measureInWindow((_bx, y, _bw, h) => {
            const foot = Math.min(paneY + paneH, keyboardTopNow(origin) ?? Infinity);
            const by = revealBy({
              pane: { y: paneY, height: foot - paneY },
              top,
              opened: { y, height: h },
              gap: tokens.spaceMd,
              tapped: lineY,
            });
            if (by > 0) pane.scrollTo({ y: offset.current + by, animated: !reduced });
          });
        });
      });
    },
    [top, reduced, origin],
  );
  return { scroller, offset, onScroll, reveal };
}
