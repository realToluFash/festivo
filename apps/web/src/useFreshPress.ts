import { type KeyboardEvent, type MouseEvent, type PointerEvent, useRef } from 'react';

import { offButton } from './offButton.ts';

/** `offButton` for a Send that confirms the check on screen: `shown` is that check, null while it is off. A browser clicks a button that came on under a press already down, so a click counts only for the check its press began on (sc-224181). */
export function useFreshPress(shown: object | null) {
  const press = useRef<{ on: object | null } | null>(null);

  const begin = (button: HTMLButtonElement, lifted: 'pointerup' | 'keyup') => {
    press.current = { on: shown };
    // Lifted elsewhere it never clicks, and a screen reader's own click, which has no press, would be held to it.
    document.addEventListener(
      lifted,
      ({ target }) => {
        if (!button.contains(target as Node)) press.current = null;
      },
      { capture: true, once: true },
    );
  };

  return {
    ...offButton(shown == null),
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) =>
      begin(event.currentTarget, 'pointerup'),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!event.repeat) begin(event.currentTarget, 'keyup');
      else if (event.key === 'Enter') event.preventDefault();
    },
    onClickCapture: (event: MouseEvent<HTMLButtonElement>) => {
      const began = press.current;
      press.current = null;
      offButton(shown == null || (began != null && began.on !== shown)).onClickCapture(event);
    },
  };
}
