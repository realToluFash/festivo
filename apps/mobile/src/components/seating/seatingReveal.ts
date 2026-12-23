import { useCallback, useRef } from 'react';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ViewInstance,
} from 'react-native';
import { revealBy } from '../../kit/seatingListOpen.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';

export type Reveal = (view: ViewInstance | null, line: ViewInstance | null) => void;

export function useSeatingReveal(top: number) {
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const reduced = useReducedMotion();
  const reveal = useCallback<Reveal>(
    (view, line) => {
      const pane = scroller.current;
      if (view == null || line == null || pane == null) return;
      pane.measureInWindow((_x, paneY, _w, paneH) => {
        line.measureInWindow((_lx, lineY) => {
          view.measureInWindow((_vx, y, _vw, height) => {
            const by = revealBy({
              pane: { y: paneY, height: paneH },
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
    [top, reduced],
  );

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  };

  return { scroller, onScroll, reveal };
}
