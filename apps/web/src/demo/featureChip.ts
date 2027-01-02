import { clustersOf } from './enquiryToEvent.ts';
import { letterEm } from './letterEm.ts';
import { FW } from './roomFeatures.ts';
import { textWidth } from './seatingText.ts';

export const SCREEN_CHIP_FONT = '600 12px "Instrument Sans", sans-serif';
export const SCREEN_CHIP_PAD = 8;
export const SCREEN_CHIP_MOST = 160;
export const SCREEN_CHIP_FLOOR = 64;
export const SCREEN_CHIP_LINE = 18;
export const SCREEN_CHIP_EDGE = 2;
export const WALL_GAP = 4;

/** AC bullet 1's names, and the one saved longer in the panel. */
export const CHIP_NAMES = {
  wide: 'W'.repeat(40),
  marks: 'Ọ̀'.repeat(40),
  spaced: 'Zona de fotografía con los novios',
  saved: 'Cake table and guest book by the doors',
} as const;

/** Instrument Sans 600 at 12 px, a cluster at a time, for tests without a canvas; marks add no width. */
export function estimate(text: string): number {
  let em = 0;

  for (const cluster of clustersOf(text)) {
    em += letterEm(cluster.normalize('NFD')[0] ?? '');
  }
  return em * 12;
}

export type Measure = (text: string) => number;

export const drawnWidth: Measure = (text) =>
  navigator.userAgent.includes('jsdom') ? estimate(text) : textWidth(text, SCREEN_CHIP_FONT, 0);

function broken(word: string, most: number, measure: Measure): string[] {
  const lines: string[] = [];
  let line = '';

  for (const cluster of clustersOf(word)) {
    if (line !== '' && measure(line + cluster) > most) {
      lines.push(line);
      line = cluster;
    } else line += cluster;
  }
  return line === '' ? lines : [...lines, line];
}

/** Wrapped at its spaces; a word too wide alone breaks between graphemes (UAX #29), never inside one. */
export function screenChipLines(
  name: string,
  most: number,
  measure: Measure = drawnWidth,
): string[] {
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
  const room = walls.x1 - walls.x0 - 2 * WALL_GAP - 2 * SCREEN_CHIP_PAD;

  return Math.max(SCREEN_CHIP_FLOOR, Math.min(SCREEN_CHIP_MOST, room));
}

function along(at: number, size: number, from: number, to: number): number {
  if (size + 2 * WALL_GAP > to - from) return (from + to) / 2;
  return Math.min(Math.max(at, from + size / 2 + WALL_GAP), to - size / 2 - WALL_GAP);
}

/** sc-112629: the chip is its name as drawn plus 8 px of white each side, a line taller for each line, kept inside the walls or centred across a room smaller than it. */
export function chipLayout(
  name: string,
  x: number,
  y: number,
  walls: Walls,
  measure: Measure = drawnWidth,
): ChipLayout {
  const lines = screenChipLines(name, lineRoom(walls), measure);
  const w = Math.max(0, ...lines.map((line) => measure(line))) + 2 * SCREEN_CHIP_PAD;
  const h = lines.length * SCREEN_CHIP_LINE + 2 * SCREEN_CHIP_EDGE;

  return {
    lines,
    w,
    h,
    cx: along(x, w, walls.x0, walls.x1),
    cy: along(y, h, walls.y0, walls.y1),
  };
}

/** The Exit chip, one line with its picture, kept inside the walls. */
export function exitChip(x: number, y: number, walls: Walls): Omit<ChipLayout, 'lines'> {
  const w = FW.exit.length * 7.2 + 40;
  const h = 22;

  return {
    w,
    h,
    cx: Math.min(Math.max(x, walls.x0 + w / 2 + WALL_GAP), walls.x1 - w / 2 - WALL_GAP),
    cy: Math.min(Math.max(y, walls.y0 + h / 2 + WALL_GAP), walls.y1 - h / 2 - WALL_GAP),
  };
}
