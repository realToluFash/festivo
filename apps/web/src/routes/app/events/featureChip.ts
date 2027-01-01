import { visibleLength } from '@soirely/domain';

import { textWidth } from '../../../textWidth.ts';

export const CHIP_FONT = '600 12px "Instrument Sans", sans-serif';
export const CHIP_PAD = 8;
export const CHIP_MOST = 160;
export const CHIP_FLOOR = 64;
export const CHIP_LINE = 18;
export const CHIP_EDGE = 2;
export const WALL_GAP = 4;
const EXIT_H = 22;

export type Measure = (text: string) => number;

const segmenter = new Intl.Segmenter();

function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (one) => one.segment);
}

const NARROW = new Set([..."iljtfr.,:;’'/()|!· "]);
const WIDE = new Set([...'mwMW@%']);

/** Instrument Sans 600 at 12 px a grapheme at a time, where there is no canvas; marks add no width. */
export function estimate(text: string): number {
  let em = 0;

  for (const cluster of graphemes(text)) {
    const letter = cluster.normalize('NFD')[0] ?? '';

    if (NARROW.has(letter)) em += 0.3;
    else if (WIDE.has(letter)) em += 0.82;
    else if (/\d/u.test(letter)) em += 0.56;
    else if (letter !== letter.toLowerCase()) em += 0.64;
    else em += 0.52;
  }
  return em * 12;
}

/** Measured again on each draw, so a name measured in the fallback is not kept. */
export const drawnWidth: Measure = (text) => textWidth(text, CHIP_FONT, estimate);

function broken(word: string, most: number, measure: Measure): string[] {
  const lines: string[] = [];
  let line = '';

  for (const cluster of graphemes(word)) {
    if (line !== '' && measure(line + cluster) > most) {
      lines.push(line);
      line = cluster;
    } else line += cluster;
  }
  return line === '' ? lines : [...lines, line];
}

/** Wrapped at its spaces; a word too wide alone breaks between graphemes (UAX #29), never inside one. */
export function chipLines(name: string, most: number, measure: Measure = drawnWidth): string[] {
  const lines: string[] = [];

  for (const word of name.split(' ').filter((one) => one !== '')) {
    const last = lines.at(-1);

    if (last != null && measure(`${last} ${word}`) <= most)
      lines[lines.length - 1] = `${last} ${word}`;
    else if (measure(word) <= most) lines.push(word);
    else lines.push(...broken(word, most, measure));
  }
  return lines;
}

export interface Walls {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface ChipLayout {
  lines: string[];
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** The widest a line of name may be: 160 px, or the room on screen less 4 px each wall and the white, never under 64 px. */
export function lineRoom(walls: Walls): number {
  const room = walls.x1 - walls.x0 - 2 * WALL_GAP - 2 * CHIP_PAD;

  return Math.max(CHIP_FLOOR, Math.min(CHIP_MOST, room));
}

/** 4 px inside the walls and as near its feature as they allow, or centred on a room smaller than the chip. */
export function within(at: number, size: number, from: number, to: number): number {
  if (size + 2 * WALL_GAP > to - from) return (from + to) / 2;
  return Math.min(Math.max(at, from + size / 2 + WALL_GAP), to - size / 2 - WALL_GAP);
}

/** sc-112629: the name as drawn plus 8 px of white each side, a line taller for each line of it. */
export function chipLayout(
  name: string,
  x: number,
  y: number,
  walls: Walls,
  measure: Measure = drawnWidth,
): ChipLayout {
  const lines = chipLines(name, lineRoom(walls), measure);
  const w = Math.max(0, ...lines.map((line) => measure(line))) + 2 * CHIP_PAD;
  const h = lines.length * CHIP_LINE + 2 * CHIP_EDGE;

  return {
    lines,
    w,
    h,
    cx: within(x, w, walls.x0, walls.x1),
    cy: within(y, h, walls.y0, walls.y1),
  };
}

/** The Exit chip, one line with its picture, kept inside the walls. */
export function exitChip(
  words: string,
  x: number,
  y: number,
  walls: Walls,
): Omit<ChipLayout, 'lines'> {
  const w = visibleLength(words) * 7.2 + 40;

  return {
    w,
    h: EXIT_H,
    cx: Math.min(Math.max(x, walls.x0 + w / 2 + WALL_GAP), walls.x1 - w / 2 - WALL_GAP),
    cy: Math.min(Math.max(y, walls.y0 + EXIT_H / 2 + WALL_GAP), walls.y1 - EXIT_H / 2 - WALL_GAP),
  };
}
