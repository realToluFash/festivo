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

import { afterMount } from '../../components/afterMount.ts';
import { checkPageAt, heldAt } from './heldAt.ts';

/** Set by the phone's conversation and the tablet's pane: where a block that must open whole sits in its stream. */
export const HoldTop = createContext<((y: number | null) => void) | null>(null);

export type HeldBox = { top: number; foot: number; atFoot: boolean };

/** Set by the tablet's pane where the whole of it scrolls as one page: the held block's place in the stream (sc-216731). */
export const HoldBox = createContext<((box: HeldBox | null) => void) | null>(null);

/** A block the stream scrolls to from its top, not past it, when it is taller than the screen; `atFoot` shows its end instead, where Send's outcome is (sc-203546). */
export function Held({ children, atFoot = false }: { children: ReactNode; atFoot?: boolean }) {
  const hold = useContext(HoldTop);
  const holdBox = useContext(HoldBox);
  const at = useRef<{ top: number; foot: number } | null>(null);

  useLayoutEffect(() => {
    if (atFoot) hold?.(null);
  }, [atFoot, hold]);

  useLayoutEffect(() => {
    if (at.current != null) holdBox?.({ ...at.current, atFoot });
  }, [atFoot, holdBox]);

  useEffect(() => () => hold?.(null), [hold]);
  useEffect(() => () => holdBox?.(null), [holdBox]);

  return (
    <View
      style={styles.held}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        at.current = { top: y, foot: y + height };
        hold?.(atFoot ? null : y);
        holdBox?.({ ...at.current, atFoot });
      }}
    >
      {children}
    </View>
  );
}

/** Moves now, and again once mounted: Android scrolls before a taller check is, and stops at its old end (sc-216731). */
function useMovedOnceMounted(move: () => void) {
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => () => pending.current?.(), [move]);

  return useCallback(() => {
    pending.current?.();
    move();
    pending.current = afterMount(move);
  }, [move]);
}

const neverPaused = { current: { on: false } };

/** What a stream ending in a held block needs: the phone's conversation and the tablet's pane both open one this way. */
export function useHeldStream(
  stream: RefObject<ScrollViewInstance | null>,
  toEnd: boolean,
  paused: RefObject<{ on: boolean }> = neverPaused,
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
    const at = heldAt(view.current);
    if (at === 'end') stream.current?.scrollToEnd({ animated: false });
    else stream.current?.scrollTo({ y: at, animated: false });
  }, [paused, stream, toEnd]);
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

/** The tablet's pane as one page on its side at larger text: rests at the held check each time it is laid out (sc-216731). */
export function useCheckPage(page: RefObject<ScrollViewInstance | null>, on: boolean) {
  const view = useRef({ content: 0, height: 0, streamAt: 0, held: null as HeldBox | null });
  const move = useCallback(() => {
    const at = on ? checkPageAt(view.current) : 0;
    if (at != null) page.current?.scrollTo({ y: at, animated: false });
  }, [on, page]);
  const settle = useMovedOnceMounted(move);
  const box = useCallback(
    (held: HeldBox | null) => {
      view.current.held = held;
      if (held != null) settle();
    },
    [settle],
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
  const onStream = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.streamAt = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );
  useLayoutEffect(settle, [settle]);

  return { box, onLayout, onContentSizeChange, onStream };
}

const styles = StyleSheet.create({
  held: { gap: 14 },
});
