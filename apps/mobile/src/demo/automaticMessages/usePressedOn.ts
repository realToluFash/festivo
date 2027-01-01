import { useLayoutEffect, useRef } from 'react';
import type { ViewProps } from 'react-native';

/** What a press is for that no review was waiting for. */
const NOTHING = -1;
/** A finger this soon after a change, or after another such finger, was aimed at what stood there before. */
const AIMED_MS = 700;
/** How long after a finger lifts a browser may still send its click. */
const CLICK_MS = 500;

/** Which review a press is for: the one that stood as the finger came down. A browser clicks a button that was off then. A key or a screen reader has no finger, and presses for what stands. */
export function usePressedOn(stands: number | null, changed: boolean) {
  const shown = useRef({ stands, since: -Infinity });
  const finger = useRef({ on: NOTHING, up: -Infinity });
  useLayoutEffect(() => {
    if (shown.current.stands === stands) return;
    shown.current = { stands, since: changed ? Date.now() : -Infinity };
  }, [stands, changed]);

  const down = () => {
    const moved = Date.now() - shown.current.since < AIMED_MS;
    if (moved) shown.current.since = Date.now();
    finger.current = { on: moved ? NOTHING : (shown.current.stands ?? NOTHING), up: Infinity };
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
  };
}
