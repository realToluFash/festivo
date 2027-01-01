import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { type LayoutChangeEvent, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { type HeldBox, useMovedOnceMounted } from '../../components/messages/useCheckPage.ts';
import { heldAt, heldOnPageAt } from './heldAt.ts';

/** Set by the phone's conversation and the tablet's pane: where a block that must open whole sits in its stream. */
export const HoldTop = createContext<((y: number | null) => void) | null>(null);

/** Set by the tablet's pane where the whole of it scrolls as one page: the held block's place in the stream (sc-216731). */
export const HoldBox = createContext<((box: HeldBox | null) => void) | null>(null);

/** A block the stream scrolls to from its top, not past it, when it is taller than the screen; `atFoot` shows its end instead, where Send's outcome is (sc-203546). */
export function Held({ children, atFoot = false }: { children: ReactNode; atFoot?: boolean }) {
  const hold = useContext(HoldTop);
  const holdBox = useContext(HoldBox);
  const at = useRef<HeldBox | null>(null);

  useLayoutEffect(() => {
    if (atFoot) hold?.(null);
  }, [atFoot, hold]);

  useLayoutEffect(() => {
    if (at.current != null) holdBox?.(at.current);
    return () => holdBox?.(null);
  }, [holdBox]);

  useEffect(() => () => hold?.(null), [hold]);

  return (
    <View
      style={styles.held}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        at.current = { top: y, foot: y + height };
        hold?.(atFoot ? null : y);
        holdBox?.(at.current);
      }}
    >
      {children}
    </View>
  );
}

const neverPaused = { current: { on: false } };

/** What a stream ending in a held block needs: the phone's conversation and the tablet's pane both open one this way. */
export function useHeldStream(
  stream: RefObject<ScrollViewInstance | null>,
  toEnd: boolean,
  paused: RefObject<{ on: boolean }> = neverPaused,
  /** Set where the whole page scrolls: where the stream and the message box under it start on that page. */
  onPage?: RefObject<{ streamAt: number; footAt: number }>,
) {
  const view = useRef<{ content: number; height: number; held: number | null }>({
    content: 0,
    height: 0,
    held: null,
  });
  const kept = useRef(false);
  const keep = useCallback(() => {
    kept.current = true;
  }, []);
  const resume = useCallback(() => {
    kept.current = false;
  }, []);
  const move = useCallback(() => {
    if (!toEnd || paused.current.on || kept.current) return;
    const at =
      onPage == null
        ? heldAt(view.current)
        : heldOnPageAt({
            ...view.current,
            streamAt: onPage.current.streamAt,
            footAt: onPage.current.footAt,
          });
    if (at === 'end') stream.current?.scrollToEnd({ animated: false });
    else stream.current?.scrollTo({ y: at, animated: false });
  }, [onPage, paused, stream, toEnd]);
  const settle = useMovedOnceMounted(move);
  const hold = useCallback(
    (y: number | null) => {
      view.current.held = y;
      if (y != null) settle();
      else resume();
    },
    [resume, settle],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.height = event.nativeEvent.layout.height;
      settle();
    },
    [settle],
  );
  const onContentSizeChange = useCallback(
    (_: number, height: number) => {
      view.current.content = height;
      settle();
    },
    [settle],
  );

  return { hold, onLayout, onContentSizeChange, settle, keep, resume };
}

const styles = StyleSheet.create({
  held: { gap: 14 },
});
