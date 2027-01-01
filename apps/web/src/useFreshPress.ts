import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { offButton } from './offButton.ts';

type Press = { on: object | null; pointerId: number | null };

/** `offButton` for a Send that confirms the check on screen: `shown` is that check, null while it is off. A browser clicks a button that came on under a press already down, so a click counts only for the check its press began on (sc-224181). */
export function useFreshPress(shown: object | null) {
  const press = useRef<Press | null>(null);

  const begin = (button: HTMLButtonElement, begun: Press) => {
    press.current = begun;

    const ended = new AbortController();
    const end = (event: Event) => {
      if (begun.pointerId != null && (event as PointerEvent).pointerId !== begun.pointerId) return;
      ended.abort();
      // Cancelled or lifted elsewhere it never clicks, and a screen reader's own click, which has no press, would be held to it.
      const clicks = event.type !== 'pointercancel' && button.contains(event.target as Node);
      if (!clicks && press.current === begun) press.current = null;
    };
    const ends = begun.pointerId == null ? ['keyup'] : ['pointerup', 'pointercancel'];
    for (const type of ends) {
      document.addEventListener(type, end, { capture: true, signal: ended.signal });
    }
  };

  return {
    ...offButton(shown == null),
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button === 0) {
        begin(event.currentTarget, { on: shown, pointerId: event.pointerId });
      }
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!event.repeat) begin(event.currentTarget, { on: shown, pointerId: null });
      else if (event.key === 'Enter') event.preventDefault();
    },
    onClickCapture: (event: MouseEvent<HTMLButtonElement>) => {
      // A pointer's click always counts itself in `detail`, so a click of 0 is never the pointer press's own.
      const independent = press.current?.pointerId != null && event.detail === 0;
      const began = independent ? null : press.current;
      if (!independent) press.current = null;
      offButton(shown == null || (began != null && began.on !== shown)).onClickCapture(event);
    },
  };
}
