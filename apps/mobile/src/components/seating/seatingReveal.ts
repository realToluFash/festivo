import { createContext, useCallback, useRef } from 'react';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ViewInstance,
} from 'react-native';
import { revealBy } from '../../kit/seatingListOpen.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { keyboardTopNow } from '../keyboardWatch.ts';
import { useWindowOrigin } from '../Screen.tsx';

export type Reveal = (view: ViewInstance | null, line: ViewInstance | null) => void;

export const SeatingRevealContext = createContext<Reveal | null>(null);

export function useSeatingReveal(top: number) {
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const reduced = useReducedMotion();
  const origin = useWindowOrigin();
  const reveal = useCallback<Reveal>(
    (view, line) => {
      const pane = scroller.current;
      if (view == null || line == null || pane == null) return;
      pane.measureInWindow((_x, paneY, _w, paneH) => {
        line.measureInWindow((_lx, lineY) => {
          view.measureInWindow((_vx, y, _vw, height) => {
            const foot = Math.min(paneY + paneH, keyboardTopNow(origin) ?? Infinity);
            const by = revealBy({
              pane: { y: paneY, height: foot - paneY },
              top,
              opened: { y, height },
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

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  };

  return { scroller, onScroll, reveal };
}
