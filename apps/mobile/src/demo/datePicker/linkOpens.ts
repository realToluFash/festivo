import { createContext, useContext, useEffect, useRef } from 'react';

import type { Begins } from '../../components/datePicker/DatePickerCard.tsx';

/** Held for the first calendar of a page that a link opened, and let go as that opens. */
export interface LinkOpening {
  peek: () => Begins | null;
  letGo: () => void;
}

export function linkOpening(begins: Begins): LinkOpening {
  let held: Begins | null = begins;

  return {
    peek: () => held,
    letGo: () => {
      held = null;
    },
  };
}

const NONE: LinkOpening = { peek: () => null, letGo: () => undefined };

export const LinkOpens = createContext(NONE);

/** Presses a form’s date for a link that opens on its calendar. */
export function useLinkedPress(press: () => void): void {
  const link = useContext(LinkOpens);
  const latest = useRef(press);

  useEffect(() => {
    if (link.peek() != null) latest.current();
  }, [link]);
}
