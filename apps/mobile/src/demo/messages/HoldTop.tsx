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
import {
  HOLD_STARTS,
  type Hold,
  checkPageAt,
  holdAfter,
  writingPageAt,
} from '../../kit/checkSettle.ts';
import { heldAt } from './heldAt.ts';

/** Set by the phone's conversation and the tablet's pane: where a block that must open whole sits in its stream. */
export const HoldTop = createContext<((y: number | null) => void) | null>(null);

export type HeldBox = { top: number; foot: number };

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

/** Moves now, and again once mounted: Android scrolls before a taller check is, and stops at its old end (sc-216731). */
function useMovedOnceMounted(move: () => void) {
  const pending = useRef<(() => void) | null>(null);
  // A layout effect, or it would cancel the settle the same commit's layout effects have just queued.
  useLayoutEffect(() => () => pending.current?.(), [move]);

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

/** How the last press of Send on the check failed, or null while none has. */
export type CheckOutcome = 'unsure' | 'offline' | 'refused' | null;

/** The tablet's pane as one page on its side at larger text: opens at the held check, or at its foot once a press fails, then stays where the host drags it; a message box being written in stays in view (sc-216731). */
export function useCheckPage(
  page: RefObject<ScrollViewInstance | null>,
  on: boolean,
  outcome: CheckOutcome,
  subjectFocused: () => boolean,
) {
  const view = useRef({ content: 0, height: 0, streamAt: 0, footAt: 0 });
  const held = useRef<HeldBox | null>(null);
  const hold = useRef<Hold>(HOLD_STARTS);
  const focused = useRef(false);
  const writing = useRef(false);
  const inSubject = useRef(subjectFocused);
  useLayoutEffect(() => {
    inSubject.current = subjectFocused;
  }, [subjectFocused]);

  const move = useCallback(() => {
    if (on && hold.current.dragged && !writing.current) return;
    const checkAt = () =>
      checkPageAt({ ...view.current, held: held.current, atFoot: hold.current.failed });
    const writeAt = () => writingPageAt({ ...view.current, subject: inSubject.current() });
    const at = on ? (writing.current ? writeAt() : checkAt()) : 0;
    if (at != null) page.current?.scrollTo({ y: at, animated: false });
  }, [on, page]);
  const settle = useMovedOnceMounted(move);

  const write = useCallback(() => {
    writing.current = true;
    hold.current = holdAfter(hold.current, { kind: 'drag', kept: true });
  }, []);
  const keep = useCallback(() => {
    writing.current = false;
    hold.current = holdAfter(hold.current, { kind: 'drag', kept: true });
  }, []);
  const onFootFocus = useCallback(() => {
    focused.current = true;
    if (!on) return;
    write();
    settle();
  }, [on, settle, write]);
  const onFootBlur = useCallback(() => {
    focused.current = false;
    writing.current = false;
  }, []);
  const box = useCallback(
    (at: HeldBox | null) => {
      held.current = at;
      if (at != null) settle();
    },
    [settle],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { height } = event.nativeEvent.layout;
      // The keys can come back up for a field that never lost its focus.
      if (on && focused.current && height < view.current.height) write();
      view.current.height = height;
      settle();
    },
    [on, settle, write],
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
  const onFoot = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.footAt = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );

  useLayoutEffect(() => {
    writing.current = false;
    hold.current = holdAfter(hold.current, { kind: 'holdChanged' });
  }, [on]);
  useLayoutEffect(() => {
    if (outcome != null) writing.current = false;
    hold.current = holdAfter(hold.current, {
      kind: outcome != null ? 'pressFailed' : 'pressAgain',
    });
    settle();
  }, [on, outcome, settle]);

  return {
    box,
    keep,
    onLayout,
    onContentSizeChange,
    onStream,
    onFoot,
    onFootFocus,
    onFootBlur,
  };
}

const styles = StyleSheet.create({
  held: { gap: 14 },
});
