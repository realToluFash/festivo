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

import { revealBy, revealInColumn } from '../../kit/seatingListOpen.ts';
import { keyboardTopNow } from '../keyboardWatch.ts';
import { useWindowOrigin } from '../Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';

export type Reveal = (view: ViewInstance | null, line: ViewInstance | null) => void;

/** Scrolls the List, or the iPad's panel (upright at the accessibility sizes, its page), just far enough to show what a tap opened under a row, never past the line tapped (sc-138425, #145123). */
export const RevealContext = createContext<Reveal>(() => undefined);

/** The column the List sits in while the strip is up, and the first thing in it that scrolls, which says how far it has. */
interface ListColumn {
  scroller: RefObject<ScrollViewInstance | null>;
  first: RefObject<ViewInstance | null>;
  /** The height of the strip pinned over the column's top, 0 where it scrolls with the page (sc-204115). */
  pinned: RefObject<number>;
}

export const ListColumnContext = createContext<ListColumn | null>(null);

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

/** Leaving a form can refuse its field with the error below the panel's foot, where the tap seems to do nothing: each new `refusal` brings the field and its error into sight. */
export function RefusalInSight({ refusal, children }: { refusal: unknown; children: ReactNode }) {
  const reveal = useContext(RevealContext);
  const field = useRef<ViewInstance>(null);
  useEffect(() => {
    if (refusal == null) return undefined;
    const frame = requestAnimationFrame(() => reveal(field.current, field.current));
    return () => cancelAnimationFrame(frame);
  }, [refusal, reveal]);
  return <View ref={field}>{children}</View>;
}

/** What a scroll view needs to reveal: its ref, its offset as its onScroll keeps it, and the reveal its context carries; `top` is what floats over its first lines, and the keys, while up, are its foot. A `column` around it scrolls first. */
export function useReveal(top: number, column: ListColumn | null = null) {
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
            const keysTop = keyboardTopNow(origin) ?? Infinity;
            const aboveKeys = (boxY: number, boxH: number) => ({
              y: boxY,
              height: Math.min(boxY + boxH, keysTop) - boxY,
            });
            const at = { top, opened: { y, height: h }, gap: tokens.spaceMd, tapped: lineY };
            const scrollPane = (by: number) => {
              if (by > 0) pane.scrollTo({ y: offset.current + by, animated: !reduced });
            };
            const around = column?.scroller.current;
            const first = column?.first.current;
            if (column == null || around == null || first == null) {
              scrollPane(revealBy({ ...at, pane: aboveKeys(paneY, paneH) }));
              return;
            }
            around.measureInWindow((_cx, columnY, _cw, columnH) => {
              first.measureInWindow((_fx, firstY) => {
                const pinned = column.pinned.current;
                const columnTop = columnY + pinned;
                const by = revealInColumn({
                  ...at,
                  pane: { y: paneY, height: paneH },
                  column: aboveKeys(columnTop, columnH - pinned),
                });
                if (by.column > 0)
                  around.scrollTo({ y: columnTop - firstY + by.column, animated: !reduced });
                scrollPane(by.pane);
              });
            });
          });
        });
      });
    },
    [top, column, reduced, origin],
  );
  return { scroller, offset, onScroll, reveal };
}
