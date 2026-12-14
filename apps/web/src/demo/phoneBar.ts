import {
  type RefObject,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { usePhoneWidth } from '../phoneWidth.ts';
import { bandIsTight } from '../routes/app/bandRoom.ts';

/** sc-160238: the shell heads its desk page with the product's phone bar at 640 px or narrower; a shell that fits a phone keeps its own top. */
export const PhoneBarContext = createContext(false);

export function usePhoneBar(): boolean {
  return useContext(PhoneBarContext);
}

/** The shell's class at a phone's width: its bar (`.dp-bar`), unless it fits a phone (`.dp-fit`). */
export function usePhoneShell(fit: boolean): boolean {
  return usePhoneWidth() && !fit;
}

/** The product's fold (`bandRoom.ts`) on the demo's bar: where the pill would be narrower than its tile, Assistant shows its sparkle alone. */
export function useBarTight(bar: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [tight, setTight] = useState(false);
  const shown = useRef({ tight: false, frame: 0 });

  useLayoutEffect(() => {
    const row = bar.current;

    if (!on || row == null) return;

    const measure = (): void => {
      const room = row.querySelector<HTMLElement>(':scope > .sw');
      const button = row.querySelector<HTMLElement>(
        ':scope > .ap-button, :scope > .ap-button-row .ap-button',
      );
      const word = button?.querySelector<HTMLElement>('.ap-button-word');

      if (room == null || button == null || word == null) return;
      if (!shown.current.tight) shown.current.frame = button.offsetWidth - word.offsetWidth;

      const next = bandIsTight(
        { row, room, button, word },
        shown.current.tight,
        shown.current.frame,
      );

      shown.current.tight = next;
      setTight(next);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);

    observer.observe(row);

    return () => observer.disconnect();
  }, [bar, on]);

  return on && tight;
}
