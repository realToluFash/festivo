import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

import {
  HOLD_STARTS,
  type Hold,
  checkPageAt,
  holdAfter,
  writingPageAt,
} from '../../kit/checkSettle.ts';
import { afterMount } from '../afterMount.ts';

export type HeldBox = { top: number; foot: number };

/** Moves now, and again once mounted: Android scrolls before a taller check is, and stops at its old end (sc-216731). */
export function useMovedOnceMounted(move: () => void) {
  const pending = useRef<(() => void) | null>(null);
  // A layout effect, or it would cancel the settle the same commit's layout effects have just queued.
  useLayoutEffect(() => () => pending.current?.(), [move]);

  return useCallback(() => {
    pending.current?.();
    move();
    pending.current = afterMount(move);
  }, [move]);
}

/** The tablet's pane as one page on its side at larger text: opens at the held check, or at its foot once a press fails, then stays where the host drags it; a message box being written in stays in view (sc-216731). Scrolls nothing while off. */
export function useCheckPage(
  page: RefObject<ScrollViewInstance | null>,
  /** `on` is the open check scrolling as one page; turning the tablet changes it alone. */
  { checking, on }: { checking: boolean; on: boolean },
  /** How the last press of Send on the check failed, or null while none has. */
  outcome: string | null,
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
    if (!on || (hold.current.dragged && !writing.current)) return;
    const at = writing.current
      ? writingPageAt({ ...view.current, subject: inSubject.current() })
      : checkPageAt({ ...view.current, held: held.current, atFoot: hold.current.failed });
    if (at != null) page.current?.scrollTo({ y: at, animated: false });
  }, [on, page]);
  const moveMounted = useMovedOnceMounted(move);
  const settle = useCallback(() => {
    if (on) moveMounted();
  }, [on, moveMounted]);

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

  // These two before the outcome's, or a check reopened with its send unconfirmed opens at its top.
  useLayoutEffect(() => {
    hold.current = holdAfter(hold.current, { kind: 'holdChanged' });
  }, [checking]);
  useLayoutEffect(() => {
    writing.current = false;
    hold.current = holdAfter(hold.current, { kind: 'settleAfresh', refusedAt: null });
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
