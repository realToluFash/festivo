import { useLayoutEffect, useRef } from 'react';
import type { GestureResponderEvent, PointerEvent, ViewProps } from 'react-native';

/** What a press is for that no review was waiting for. */
const NOTHING = -1;
/** A finger this soon after a change, or after another such finger, was aimed at what stood there before. */
const AIMED_MS = 700;
/** How long after a finger lifts a browser may still send its click. */
const CLICK_MS = 500;

/** A browser's touch says where it is only among its fingers. */
function pageOf(
  event: (GestureResponderEvent | PointerEvent)['nativeEvent'],
  way: 'pageX' | 'pageY',
): number {
  const own = (event as { pageX?: number; pageY?: number })[way];
  if (own != null) return own;

  return 'touches' in event ? (event.touches[0]?.[way] ?? 0) : 0;
}

/** Which review a press is for: the one that stood as the finger came down. A browser clicks a button that was off then. A key or a screen reader has no finger, and presses for what stands. */
export function usePressedOn(
  stands: number | null,
  changed: boolean,
  {
    within,
    isNew = false,
    moved: inMoved = () => true,
    onFinger,
  }: {
    /** The whole of the guard, from the change itself. Left out, a finger inside it starts it again. */
    within?: number;
    /** What it holds has just taken the place of something else. */
    isNew?: boolean;
    /** Whether the finger came down where the change was. */
    moved?: (pageY: number) => boolean;
    onFinger?: (pageY: number, pageX: number) => void;
  } = {},
) {
  const shown = useRef({ stands, since: -Infinity });
  const finger = useRef({ on: NOTHING, up: -Infinity });
  useLayoutEffect(() => {
    if (shown.current.stands === stands) return;
    shown.current = { stands, since: changed ? Date.now() : -Infinity };
  }, [stands, changed]);
  useLayoutEffect(() => {
    if (isNew) shown.current.since = Date.now();
    // Only as it comes: a change after that is the one above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const down = ({ nativeEvent }: GestureResponderEvent | PointerEvent) => {
    const moved =
      Date.now() - shown.current.since < (within ?? AIMED_MS) &&
      inMoved(pageOf(nativeEvent, 'pageY'));
    if (moved && within == null) shown.current.since = Date.now();
    finger.current = { on: moved ? NOTHING : (shown.current.stands ?? NOTHING), up: Infinity };
    onFinger?.(pageOf(nativeEvent, 'pageY'), pageOf(nativeEvent, 'pageX'));
  };
  const up = () => {
    finger.current.up = Date.now();
  };
  // A mouse let go elsewhere is not told of here. One that comes back and lifts is still for what it came down on.
  const left = () => {
    if (finger.current.up === Infinity) finger.current.up = -Infinity;
  };
  const touches: Pick<
    ViewProps,
    | 'onTouchStart'
    | 'onTouchEnd'
    | 'onTouchCancel'
    | 'onPointerDown'
    | 'onPointerUp'
    | 'onPointerLeave'
    | 'onPointerCancel'
  > = {
    onTouchStart: down,
    onTouchEnd: up,
    onTouchCancel: up,
    onPointerDown: down,
    onPointerUp: up,
    onPointerLeave: left,
    onPointerCancel: left,
  };

  return {
    touches,
    pressedOn: () =>
      Date.now() - finger.current.up < CLICK_MS
        ? finger.current.on
        : (shown.current.stands ?? NOTHING),
    /** Whether the press was aimed at what it is on, even if something beside that has changed since. */
    aimed: () => Date.now() - finger.current.up >= CLICK_MS || finger.current.on !== NOTHING,
  };
}
