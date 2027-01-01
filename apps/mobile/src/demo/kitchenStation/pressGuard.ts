import { SETTLE_MS } from '../serviceNext/settle.ts';

/** How long after a finger lifts a browser may still send its click. */
const CLICK_MS = 500;

export interface PressGuard {
  /** What is guarded has just changed, or has moved. */
  shut: () => void;
  down: () => void;
  up: () => void;
  /** A mouse has left with its button down: nothing more is told of it here. */
  gone: () => void;
  /** Whether a press now was begun half a second or more after the last change. A key or a screen reader has no finger, and presses as it is heard. */
  allows: () => boolean;
}

/** A press made before something changed is not for what stands there now, however late it is let go. */
export function pressGuard(clock: () => number = Date.now): PressGuard {
  let since = -Infinity;
  let down = -Infinity;
  let up = -Infinity;

  return {
    shut: () => {
      since = clock();
    },
    down: () => {
      down = clock();
      up = Infinity;
    },
    up: () => {
      up = clock();
    },
    gone: () => {
      if (up === Infinity) up = -Infinity;
    },
    allows: () => {
      const now = clock();

      return (now - up < CLICK_MS ? down : now) - since >= SETTLE_MS;
    },
  };
}
