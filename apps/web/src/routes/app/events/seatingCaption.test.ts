import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FIT_PAD } from './seatingCamera.ts';
import { type CaptionWords, edgeName, roomCaption } from './seatingCaption.ts';

const LONG = 'Grand Ballroom, Eko Hotel and Suites, Victoria Island, Lagos';
const seven = (text: string) => Array.from(text).length * 7;
const words: CaptionWords = {
  line: (name) => (name == null ? '24 m × 18 m' : `${name} · 24 m × 18 m`),
  cut: (name) => `${name}…`,
};

describe("The room's caption stays inside the frame (sc-92246)", () => {
  it('starts at the left wall, or 12 px in from the frame when the wall is further left', () => {
    expect(roomCaption('Main hall', words, -6, 288, { widthOf: seven })).toEqual({
      x: 12,
      text: 'Main hall · 24 m × 18 m',
    });
    expect(roomCaption('Main hall', words, 16, 343, { widthOf: seven }).x).toBe(16);
    expect(roomCaption('Main hall', words, -106, 288, { widthOf: seven }).x).toBe(12);
    expect(roomCaption('Main hall', words, -60.5, 379, { widthOf: seven }).x).toBe(12);
    expect(roomCaption('Main hall', words, 4, 1000, { widthOf: seven }).x).toBe(12);
    expect(roomCaption('Main hall', words, 30, 1000, { widthOf: seven }).x).toBe(30);
  });

  it('shortens only the name, with "…", to end 12 px in from the right, and keeps the size whole', () => {
    for (const [ox, frame] of [
      [-6, 288],
      [16, 343],
    ] as const) {
      const { x, text } = roomCaption(LONG, words, ox, frame, { widthOf: seven });

      expect(text.endsWith('… · 24 m × 18 m')).toBe(true);
      expect(text).not.toContain(' … ·');
      expect(LONG.startsWith(text.slice(0, text.indexOf('…')))).toBe(true);
      expect(x + seven(text)).toBeLessThanOrEqual(frame - 12);
      expect(x + seven(text)).toBeGreaterThan(frame - 12 - 14);
    }
  });

  it('keeps the size whole when not even the name’s first character fits', () => {
    expect(roomCaption(LONG, words, 12, 100, { widthOf: seven }).text).toBe('… · 24 m × 18 m');
  });

  it('never shortens a caption that fits, nor a size with no name', () => {
    expect(roomCaption(LONG, words, 40, 1000, { widthOf: seven }).text).toBe(
      `${LONG} · 24 m × 18 m`,
    );
    expect(roomCaption(null, words, -6, 288, { widthOf: seven }).text).toBe('24 m × 18 m');
    expect(roomCaption('  ', words, -6, 40, { widthOf: seven }).text).toBe('24 m × 18 m');
  });
});

describe('The caption gives way before the first-table banner at the top (sc-114994)', () => {
  const GRAND = 'The Grand Ballroom, North Wing';
  const grand: CaptionWords = {
    line: (name) => (name == null ? '24 m × 18 m' : `${name} · 24 m × 18 m`),
    cut: (name) => `${name}…`,
  };
  // 1280 × 800: frame 718 wide, the banner x 236 to 706, y 84 to 132.
  const banner = { left: 236, top: 84, bottom: 132 };

  it('shortens only the name to end 12 px before the banner when the caption is on its rows', () => {
    // 24 m × 18 m fills the frame's width: the wall at 16, the caption centred on y 88.8.
    const { x, text } = roomCaption(GRAND, grand, 16, 718, {
      widthOf: seven,
      clear: { y: 88.8, banner },
    });

    expect(text.endsWith('… · 24 m × 18 m')).toBe(true);
    expect(GRAND.startsWith(text.slice(0, text.indexOf('…')))).toBe(true);
    expect(x + seven(text)).toBeLessThanOrEqual(banner.left - 12);
    expect(x + seven(text)).toBeGreaterThan(banner.left - 12 - 14);
  });

  it('counts a French banner on two lines by its measured bottom', () => {
    const { text } = roomCaption(GRAND, grand, 16, 718, {
      widthOf: seven,
      clear: { y: 145, banner: { ...banner, bottom: 153 } },
    });

    expect(text.endsWith('… · 24 m × 18 m')).toBe(true);
  });

  it('keeps it whole below the banner, above it, and with no banner', () => {
    // 40 m × 18 m: the caption centred on y 191.6, below the banner.
    expect(
      roomCaption(GRAND, grand, 16, 718, { widthOf: seven, clear: { y: 191.6, banner } }).text,
    ).toBe(`${GRAND} · 24 m × 18 m`);
    // 18 m × 24 m fits by its length: the caption centred on y 70, above the banner's top.
    expect(
      roomCaption(GRAND, grand, 152, 718, { widthOf: seven, clear: { y: 70, banner } }).text,
    ).toBe(`${GRAND} · 24 m × 18 m`);
    expect(
      roomCaption(GRAND, grand, 16, 718, { widthOf: seven, clear: { y: 88.8, banner: null } }).text,
    ).toBe(`${GRAND} · 24 m × 18 m`);
    expect(
      roomCaption('Main hall', grand, 16, 718, { widthOf: seven, clear: { y: 88.8, banner } }).text,
    ).toBe('Main hall · 24 m × 18 m');
  });
});

describe("The banner at the top sits on the room's top margin (sc-114994)", () => {
  it('takes its top from FIT_PAD.top, so moving the margin moves the banner with it', () => {
    const css = readFileSync(join(import.meta.dirname, 'seating.css'), 'utf8');
    const rule = /\.st-bar\.is-floor\.is-top\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

    expect(rule).toMatch(new RegExp(`(^|;)\\s*top:\\s*${FIT_PAD.top}px;`));
    expect(rule).toContain('right: var(--spaceLg);');
    expect(rule).toContain('left: auto;');
    expect(rule).toContain('transform: none;');
  });
});

describe('A single seat’s name at the canvas’s edge (sc-224520)', () => {
  it('breaks a name at the canvas edge and brings it inside, and leaves one that fits', () => {
    const seven = (words: string) => words.length * 7;

    expect(edgeName('By the door', 16.5, 288, seven)).toEqual({
      x: 25,
      half: 21,
      lines: ['By the', 'door'],
    });
    expect(edgeName('By the door', 60, 288, seven).lines).toEqual(['By the door']);
    expect(edgeName('Interpreter', 280, 288, seven)).toEqual({
      x: 245.5,
      half: 38.5,
      lines: ['Interpreter'],
    });
  });
});
