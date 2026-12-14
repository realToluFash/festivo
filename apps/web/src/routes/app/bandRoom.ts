import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { textWidth } from '../../textWidth.ts';

export interface BandParts {
  row: HTMLElement;
  room: HTMLElement;
  button: HTMLElement;
  word: HTMLElement;
  /** The switcher's name, and the width it must keep: the whole name, or its first six characters and "…" (ux, sc-169519). */
  name: { shown: HTMLElement; need: number } | null;
}

export function nameNeed(name: string, measure: (text: string) => number): number {
  const characters = Array.from(name);

  return characters.length <= 6
    ? measure(name)
    : Math.min(measure(name), measure(`${characters.slice(0, 6).join('')}…`));
}

function bandParts(sidebar: HTMLElement | null, band: HTMLElement | null): BandParts | null {
  const row = sidebar?.querySelector<HTMLElement>('.today-side');
  const room =
    row?.querySelector<HTMLElement>('.org-switcher') ??
    row?.querySelector<HTMLElement>('.today-logo');
  const button = band?.querySelector<HTMLElement>('.ap-button');
  const word = button?.querySelector<HTMLElement>('.ap-button-word');
  const shown = room?.querySelector<HTMLElement>('.sw-opener-name');

  if (row == null || room == null || button == null || word == null) return null;

  const font = shown == null ? '' : getComputedStyle(shown).font;

  return {
    row,
    room,
    button,
    word,
    name:
      shown == null
        ? null
        : {
            shown,
            need: nameNeed(shown.textContent ?? '', (text) =>
              Math.ceil(textWidth(text, font, (each) => Array.from(each).length * 7)),
            ),
          },
  };
}

/** `frame` is the pill's width less its word, taken while the word shows: the word comes back only where it fits again. */
export function bandIsTight(parts: BandParts, tight: boolean, frame: number): boolean {
  const square = parts.button.offsetHeight;
  const overflow = Math.max(0, parts.row.scrollWidth - parts.row.clientWidth);
  const spare =
    (parts.name == null
      ? parts.room.offsetWidth - square
      : parts.name.shown.clientWidth - parts.name.need) - overflow;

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
    // A name first measured in the fallback face, with nothing resized when Instrument Sans arrives, is measured again.
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) measure();
    });

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);

    for (const element of [sidebar.current, band.current])
      if (element != null) observer?.observe(element);

    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [sidebar, band, remeasure]);

  return tight;
}
