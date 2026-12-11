import { useEffect, useState } from 'react';

const CAPTION_INSET = 12;
const CAPTION_HALF = 8;
const BANNER_GAP = 12;

export const CAPTION_FONT = '600 12.5px "Instrument Sans", sans-serif';
export const NAME_FONT = '600 12px "Instrument Sans", sans-serif';

let pen: CanvasRenderingContext2D | null | undefined;

/** Measured in its font in a browser; where there is no canvas, the caller's estimate. */
export function textWidth(text: string, font: string, estimate: (text: string) => number): number {
  if (pen === undefined)
    pen = navigator.userAgent.includes('jsdom')
      ? null
      : document.createElement('canvas').getContext('2d');
  if (pen == null) return estimate(text);
  pen.font = font;
  return pen.measureText(text).width;
}

export const captionWidth = (text: string) =>
  textWidth(text, CAPTION_FONT, (shown) => Array.from(shown).length * 6.6);

export const nameWidth = (text: string) =>
  textWidth(text, NAME_FONT, (shown) => Array.from(shown).length * 6.2);

/** Draws once more as each font arrives, so text measured in the fallback is measured again. */
export function useFontsArrived(fonts: readonly string[]): void {
  const [, setArrived] = useState(0);

  useEffect(() => {
    let live = true;
    const arrived = () => {
      if (live) setArrived((n) => n + 1);
    };
    void document.fonts?.ready.then(arrived);
    for (const font of fonts) void document.fonts?.load?.(font).then(arrived);

    return () => {
      live = false;
    };
  }, [fonts]);
}

export interface CaptionWords {
  line: (name: string | null) => string;
  cut: (name: string) => string;
}

/** The first-table banner's box in the frame once it sits at the top (sc-114994). */
export interface Banner {
  left: number;
  top: number;
  bottom: number;
}

/** The room's caption (sc-92246): it starts at the left wall or 12 px in, and only the name gives way, to end 12 px in from the right, or 12 px before the banner when it is on the banner's rows (sc-114994). */
export function roomCaption(
  name: string | null,
  words: CaptionWords,
  ox: number,
  frame: number,
  {
    widthOf = captionWidth,
    clear = null,
  }: {
    widthOf?: (text: string) => number;
    clear?: { y: number; banner: Banner | null } | null;
  } = {},
): { x: number; text: string } {
  const x = Math.max(ox, CAPTION_INSET);
  const banner = clear?.banner ?? null;
  const onRows =
    clear != null &&
    banner != null &&
    clear.y - CAPTION_HALF < banner.bottom &&
    clear.y + CAPTION_HALF > banner.top;
  const end =
    onRows && banner != null
      ? Math.min(banner.left - BANNER_GAP, frame - CAPTION_INSET)
      : frame - CAPTION_INSET;
  const room = end - x;
  const whole = (name ?? '').trim();

  if (whole === '') return { x, text: words.line(null) };
  if (widthOf(words.line(whole)) <= room) return { x, text: words.line(whole) };
  const chars = Array.from(whole);
  const cutAt = (n: number) => words.line(words.cut(chars.slice(0, n).join('').trimEnd()));
  let low = 0;
  let high = chars.length - 1;

  while (low < high) {
    const mid = Math.ceil((low + high) / 2);

    if (widthOf(cutAt(mid)) <= room) low = mid;
    else high = mid - 1;
  }
  return { x, text: cutAt(low) };
}
