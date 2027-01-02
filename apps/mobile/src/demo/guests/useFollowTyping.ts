import { useRef } from 'react';

import { fieldReshaped, focusedField } from '../../components/focusedField.ts';

/** At large text the count above the group rewraps as a field is typed in, and moves that field without its own onLayout saying so. A tick moves it too, and the form stays with the box ticked. */
export function useFollowTyping() {
  const top = useRef<number | null>(null);
  const typed = useRef(false);

  return {
    typed: () => {
      typed.current = true;
    },
    ticked: () => {
      typed.current = false;
    },
    laidOut: (y: number) => {
      const moved = top.current != null && top.current !== y;
      top.current = y;
      if (moved && typed.current) fieldReshaped(focusedField());
    },
  };
}
