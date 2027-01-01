import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { offButton } from './offButton.ts';

type Press = { on: object | null };
type Presses = { pointer: Press | null; key: Press | null };

/** `offButton` for a Send that confirms the check on screen: `shown` is that check, null while it is off. A browser clicks a button that came on under a press already down, so a click counts only for the check its press began on (sc-224181). */
export function useFreshPress(shown: object | null) {
  const presses = useRef<Presses>({ pointer: null, key: null });

  const begin = (button: HTMLButtonElement, by: keyof Presses, pointerId?: number) => {
    const begun = { on: shown };
    presses.current[by] = begun;

    const ended = new AbortController();
    const end = (event: Event) => {
      if (by === 'pointer' && (event as PointerEvent).pointerId !== pointerId) return;
      ended.abort();
      // Cancelled or lifted elsewhere it never clicks, and a screen reader's own click, which has no press, would be held to it.
      const clicks = event.type !== 'pointercancel' && button.contains(event.target as Node);
      if (!clicks && presses.current[by] === begun) presses.current[by] = null;
    };
    const ends = by === 'key' ? ['keyup'] : ['pointerup', 'pointercancel'];
    for (const type of ends) {
      document.addEventListener(type, end, { capture: true, signal: ended.signal });
    }
  };

  return {
    ...offButton(shown == null),
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button === 0) begin(event.currentTarget, 'pointer', event.pointerId);
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!event.repeat) begin(event.currentTarget, 'key');
      else if (event.key === 'Enter') event.preventDefault();
    },
    onClickCapture: (event: MouseEvent<HTMLButtonElement>) => {
      // A pointer's click always counts itself in `detail`; a key's, like a screen reader's, is 0.
      const by = event.detail === 0 ? 'key' : 'pointer';
      const began = presses.current[by];
      presses.current[by] = null;
      offButton(shown == null || (began != null && began.on !== shown)).onClickCapture(event);
    },
  };
}
