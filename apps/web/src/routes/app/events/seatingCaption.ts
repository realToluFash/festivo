import { textWidth } from '../../../textWidth.ts';

const CAPTION_INSET = 12;
const CAPTION_HALF = 8;
const BANNER_GAP = 12;

export const CAPTION_FONT = '600 12.5px "Instrument Sans", sans-serif';
export const NAME_FONT = '600 12px "Instrument Sans", sans-serif';

export const captionWidth = (text: string) =>
  textWidth(text, CAPTION_FONT, (shown) => Array.from(shown).length * 6.6);

export const nameWidth = (text: string) =>
  textWidth(text, NAME_FONT, (shown) => Array.from(shown).length * 6.2);

const NAME_EDGE = 4;
/** From one line of a broken name to the next. */
export const NAME_LINE = 14;

/** A name centred on its seat; one that would leave the canvas breaks at the space nearest its middle and stands inside the edge (sc-224520). */
export function edgeName(
  name: string,
  cx: number,
  width: number,
  widthOf: (words: string) => number,
): { x: number; half: number; lines: readonly string[] } {
  const inside = (half: number) => cx - half >= NAME_EDGE && cx + half <= width - NAME_EDGE;
  const whole = widthOf(name) / 2;

  if (width === Infinity || cx < 0 || cx > width || inside(whole))
    return { x: cx, half: whole, lines: [name] };

  const middle = name.length / 2;
  const space = [...name.matchAll(/\s/gu)]
    .map((one) => one.index)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const lines = space == null ? [name] : [name.slice(0, space), name.slice(space + 1)];
  const half = Math.max(...lines.map(widthOf)) / 2;

  return { x: Math.max(NAME_EDGE + half, Math.min(width - NAME_EDGE - half, cx)), half, lines };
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
