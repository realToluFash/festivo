import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

export interface BandParts {
  row: HTMLElement;
  room: HTMLElement;
  button: HTMLElement;
  word: HTMLElement;
}

function bandParts(sidebar: HTMLElement | null, band: HTMLElement | null): BandParts | null {
  const row = sidebar?.querySelector<HTMLElement>('.today-side');
  const room =
    row?.querySelector<HTMLElement>('.org-switcher') ??
    row?.querySelector<HTMLElement>('.today-logo');
  const button = band?.querySelector<HTMLElement>('.ap-button');
  const word = button?.querySelector<HTMLElement>('.ap-button-word');

  return row != null && room != null && button != null && word != null
    ? { row, room, button, word }
    : null;
}

/** `frame` is the pill's width less its word, taken while the word shows: the word comes back only where it fits again. */
export function bandIsTight(parts: BandParts, tight: boolean, frame: number): boolean {
  const square = parts.button.offsetHeight;
  const spare =
    parts.room.offsetWidth - square - Math.max(0, parts.row.scrollWidth - parts.row.clientWidth);

  return tight ? spare < frame + parts.word.offsetWidth - square : spare < 0;
}

export function useBandTight(
  sidebar: RefObject<HTMLElement | null>,
  band: RefObject<HTMLElement | null>,
  remeasure: string,
): boolean {
  const [tight, setTight] = useState(false);
  const shown = useRef({ tight: false, frame: 0 });

  useLayoutEffect(() => {
    const measure = (): void => {
      const parts = bandParts(sidebar.current, band.current);

      if (parts == null) return;

      if (!shown.current.tight)
        shown.current.frame = parts.button.offsetWidth - parts.word.offsetWidth;

      const next = bandIsTight(parts, shown.current.tight, shown.current.frame);

      shown.current.tight = next;
      setTight(next);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);

    for (const element of [sidebar.current, band.current])
      if (element != null) observer.observe(element);

    return () => observer.disconnect();
  }, [sidebar, band, remeasure]);

  return tight;
}
