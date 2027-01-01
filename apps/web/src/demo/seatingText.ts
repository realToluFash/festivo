import { useEffect, useState } from 'react';

import { SW, say } from './seating.ts';

let measure: CanvasRenderingContext2D | null | undefined;

/** Measured in a browser, estimated in tests at perChar a character. */
export function textWidth(text: string, font: string, perChar: number): number {
  if (measure === undefined)
    measure = navigator.userAgent.includes('jsdom')
      ? null
      : document.createElement('canvas').getContext('2d');
  if (measure == null) return Array.from(text).length * perChar;
  measure.font = font;
  return measure.measureText(text).width;
}

const EDGE = 4;

/** A name centred on its seat; one that would leave the canvas breaks at the space nearest its middle and stands inside the edge (sc-224520). */
export function edgeName(
  name: string,
  cx: number,
  width: number,
  widthOf: (words: string) => number,
): { x: number; half: number; lines: readonly string[] } {
  const inside = (half: number) => cx - half >= EDGE && cx + half <= width - EDGE;
  const whole = widthOf(name) / 2;

  if (width === Infinity || cx < 0 || cx > width || inside(whole))
    return { x: cx, half: whole, lines: [name] };

  const middle = name.length / 2;
  const space = [...name.matchAll(/\s/gu)]
    .map((one) => one.index)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const lines = space == null ? [name] : [name.slice(0, space), name.slice(space + 1)];
  const half = Math.max(...lines.map(widthOf)) / 2;

  return { x: Math.max(EDGE + half, Math.min(width - EDGE - half, cx)), half, lines };
}

export const CAPTION_FONT = '600 12.5px "Instrument Sans", sans-serif';

/** Draws once more when the caption's font arrives, so what was measured in the fallback is measured again. */
export function useFontsArrived(): void {
  const [, setArrived] = useState(0);

  useEffect(() => {
    let live = true;
    const arrived = () => {
      if (live) setArrived((n) => n + 1);
    };
    void document.fonts.ready.then(arrived);
    void document.fonts.load?.(CAPTION_FONT).then(arrived);

    return () => {
      live = false;
    };
  }, []);
}

const CAPTION_INSET = 12;
const CAPTION_HALF = 8;
const BANNER_GAP = 12;

/** The first-table banner's box in the frame once it sits at the top (sc-114994). */
export type Banner = { left: number; top: number; bottom: number };

/** The room's caption (sc-92246): only the name gives way, so the size stays whole. On the banner's rows it ends 12 px before the banner (sc-114994). */
export function roomCaption(
  name: string,
  width: string,
  length: string,
  ox: number,
  frame: number,
  {
    widthOf = (text) => textWidth(text, CAPTION_FONT, 6.6),
    clear = null,
  }: {
    widthOf?: (text: string) => number;
    clear?: { y: number; banner: Banner | null } | null;
  } = {},
): { x: number; text: string } {
  const x = Math.max(ox, CAPTION_INSET);
  const banner = clear?.banner;
  const onRows =
    clear != null &&
    banner != null &&
    clear.y - CAPTION_HALF < banner.bottom &&
    clear.y + CAPTION_HALF > banner.top;
  const end = onRows
    ? Math.min(banner.left - BANNER_GAP, frame - CAPTION_INSET)
    : frame - CAPTION_INSET;
  const room = end - x;
  const whole = name.trim();
  const line = (shown: string) =>
    shown === ''
      ? say(SW.roomSize, { width, length })
      : say(SW.roomLine, { name: shown, width, length });

  if (whole === '' || widthOf(line(whole)) <= room) return { x, text: line(whole) };
  const chars = Array.from(whole);
  let low = 0;
  let high = chars.length - 1;

  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const cut = say(SW.roomNameCut, { name: chars.slice(0, mid).join('').trimEnd() });

    if (widthOf(line(cut)) <= room) low = mid;
    else high = mid - 1;
  }
  return { x, text: line(say(SW.roomNameCut, { name: chars.slice(0, low).join('').trimEnd() })) };
}
