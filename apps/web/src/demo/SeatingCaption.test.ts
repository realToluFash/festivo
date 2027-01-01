import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CHOOSE_BOTTOM,
  CHAIR_R,
  FIT_PAD,
  ROOM_ADD_TOP,
  SMALLEST_SCALE,
  WALL_UNDER,
  detailOf,
  fitTop,
  percentOf,
  planFitOf,
  sampleItems,
} from './seating.ts';
import { edgeName, roomCaption } from './seatingText.ts';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const LONG = 'Grand Ballroom, Eko Hotel and Suites, Victoria Island, Lagos';
const seven = (text: string) => Array.from(text).length * 7;

describe("The room's caption stays inside the frame (sc-92246)", () => {
  it('starts at the left wall, or 12 px in from the frame when the wall is outside it', () => {
    // 320 CSS px: frame 16 to 304, Main hall drawn from 10 to 310, so its wall is at -6 in the frame.
    expect(roomCaption('Main hall', '24 m', '18 m', -6, 288, { widthOf: seven })).toEqual({
      x: 12,
      text: 'Main hall · 24 m × 18 m',
    });
    // 375 CSS px: frame 16 to 359, the wall at 32, as before.
    expect(roomCaption('Main hall', '24 m', '18 m', 16, 343, { widthOf: seven }).x).toBe(16);
    // A 40 m room at 641 CSS px: frame 252 to 631, the wall at 191.5.
    expect(roomCaption('Main hall', '40 m', '18 m', -60.5, 379, { widthOf: seven }).x).toBe(12);
    // Zoomed and panned at 1280: the wall 4 px in is left of 12, 30 px in is right of it.
    expect(roomCaption('Main hall', '24 m', '18 m', 4, 700, { widthOf: seven }).x).toBe(12);
    expect(roomCaption('Main hall', '24 m', '18 m', 30, 700, { widthOf: seven }).x).toBe(30);
  });

  it('shortens only the name, with "…", to end 12 px in from the right, and keeps the size whole', () => {
    for (const [ox, frame] of [
      [-6, 288],
      [16, 343],
    ] as const) {
      const { x, text } = roomCaption(LONG, '24 m', '18 m', ox, frame, { widthOf: seven });

      expect(text.endsWith('… · 24 m × 18 m')).toBe(true);
      expect(LONG.startsWith(text.slice(0, text.indexOf('…')))).toBe(true);
      expect(x + seven(text)).toBeLessThanOrEqual(frame - 12);
      expect(x + seven(text)).toBeGreaterThan(frame - 12 - 14);
    }
  });

  it('never shortens a caption that fits, nor a size with no name', () => {
    expect(roomCaption(LONG, '24 m', '18 m', 40, 1000, { widthOf: seven }).text).toBe(
      `${LONG} · 24 m × 18 m`,
    );
    expect(roomCaption('', '24 m', '18 m', -6, 288, { widthOf: seven }).text).toBe('24 m × 18 m');
    expect(roomCaption('  ', '24 m', '18 m', -6, 40, { widthOf: seven }).text).toBe('24 m × 18 m');
  });
});

describe('The caption gives way before the first-table banner at the top (sc-114994)', () => {
  const GRAND = 'The Grand Ballroom, North Wing';
  // 1280 × 800: frame 718 wide, the banner x 232 to 702, y 84 to 132.
  const banner = { left: 232, top: 84, bottom: 132 };

  it('shortens only the name to end 12 px before the banner when the caption is on its rows', () => {
    // 24 m × 18 m fills the frame's width: the wall at 16, the caption centred on y 88.75.
    const { x, text } = roomCaption(GRAND, '24 m', '18 m', 16, 718, {
      widthOf: seven,
      clear: { y: 88.75, banner },
    });

    expect(text.endsWith('… · 24 m × 18 m')).toBe(true);
    expect(GRAND.startsWith(text.slice(0, text.indexOf('…')))).toBe(true);
    expect(x + seven(text)).toBeLessThanOrEqual(banner.left - 12);
    expect(x + seven(text)).toBeGreaterThan(banner.left - 12 - 14);
  });

  it('keeps it whole below the banner, above it, and with no banner', () => {
    // 40 m × 18 m: the caption centred on y 191.6, below the banner.
    expect(
      roomCaption(GRAND, '40 m', '18 m', 16, 718, { widthOf: seven, clear: { y: 191.6, banner } })
        .text,
    ).toBe(`${GRAND} · 40 m × 18 m`);
    // 18 m × 24 m fits by its length: the caption centred on y 70, above the banner's top.
    expect(
      roomCaption(GRAND, '18 m', '24 m', 152, 718, { widthOf: seven, clear: { y: 70, banner } })
        .text,
    ).toBe(`${GRAND} · 18 m × 24 m`);
    expect(
      roomCaption(GRAND, '24 m', '18 m', 16, 718, {
        widthOf: seven,
        clear: { y: 88.75, banner: null },
      }).text,
    ).toBe(`${GRAND} · 24 m × 18 m`);
    expect(
      roomCaption('Main hall', '24 m', '18 m', 16, 718, {
        widthOf: seven,
        clear: { y: 88.75, banner },
      }).text,
    ).toBe('Main hall · 24 m × 18 m');
  });
});

describe("The banner at the top sits on the room's top margin (sc-114994)", () => {
  it('takes its top from FIT_PAD.top, so moving the margin moves the banner with it', () => {
    const css = readFileSync(join(import.meta.dirname, 'seating.css'), 'utf8');
    const rule = /\.st-bar\.is-floor\.is-top\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

    expect(rule).toMatch(new RegExp(`(^|;)\\s*top:\\s*${FIT_PAD.top}px;`));
  });
});

describe("The opening view keeps the room's caption clear of the select bar (sc-115089)", () => {
  // The canvas at 1280 × 800 is 718 × 720; the caption is drawn from the top wall − 22 to − 7.
  const rooms = [
    { name: 'Main hall', w: 2400, l: 1800 },
    { name: 'Main hall', w: 4000, l: 1800 },
    { name: 'Main hall', w: 1800, l: 2400 },
    { name: 'Main hall', w: 1000, l: 3000 },
  ];

  it.each([CHOOSE_BOTTOM, 170])('puts the caption under a bar ending at %i px', (bottom) => {
    for (const room of rooms) {
      const { oy } = planFitOf(718, 720, room, fitTop(bottom));

      expect(oy - 22).toBeGreaterThan(bottom + 10 - 1e-9);
    }
  });

  it('keeps a 12 m × 20 m room’s caption clear in the 560 px canvas at 641 px, at 25% (sc-222875)', () => {
    // The bar takes two rows there and ends at 230 in the canvas, 379 px wide.
    const fit = planFitOf(379, 560, { name: 'Main hall', w: 1200, l: 2000 }, fitTop(230));

    expect(percentOf(fit.s)).toBe(25);
    expect(fit.oy - 22).toBeGreaterThanOrEqual(230 + 10);
    expect(fit.oy + 2000 * fit.s).toBeLessThanOrEqual(560);
  });

  it('leaves the opening view as it was with no select bar', () => {
    expect(fitTop(null)).toBe(FIT_PAD.top);
    expect(planFitOf(718, 720, rooms[0]!, fitTop(null))).toEqual(planFitOf(718, 720, rooms[0]!));
  });
});

describe('The fitted room stands above Add to the room (sc-224520)', () => {
  const hall = { name: 'Main hall', w: 2400, l: 1800 };
  const door = sampleItems().find((item) => item.id === 'door')!;

  it('takes the button’s top from where the CSS stands it, plus its 44 px', () => {
    const features = stylesheet(import.meta.dirname, 'roomFeatures.css');
    const narrow = mediaBlock(
      '(width <= 40rem)',
      stylesheet(import.meta.dirname, 'deskReflow.css'),
    );
    const up = '.today.desk:not(.dp-fit) .st-canvas.is-room-add-up';
    const px = (name: string, rule: string) =>
      Number(new RegExp(`(?:^|[;{\\s])${name}: (\\d+)px;`, 'u').exec(rule)?.[1]);

    expect(cssRule('.rf-add-pill', features)).toContain('height: var(--sizeHit);');
    expect(ROOM_ADD_TOP).toEqual({
      usual: px('bottom', cssRule('.rf-add', features)) + 44,
      zoomDown: px('--stRoomAdd', cssRule(up, narrow)) + 44,
      zoomUp: px('--stRoomAdd', cssRule(`${up}.is-zoom-up`, narrow)) + 44,
    });
  });

  // Each canvas without the height it gains for the button, as Seating fits it.
  it.each([
    [1280, 718, 720, 124, 124],
    [410, 378, 704, 276, 124],
    [375, 343, 704, 276, 110],
    [320, 288, 764, 382, 94],
  ])(
    'keeps By the door clear of it at %i px, the caption still under the bar',
    (_, w, h, bar, up) => {
      const { s, oy } = planFitOf(w, h, hall, fitTop(bar), up);

      expect(oy + (door.y + CHAIR_R) * s).toBeLessThan(h - up);
      expect(oy + hall.l * s).toBeLessThanOrEqual(h - up + WALL_UNDER + 1e-9);
      expect(oy - 22).toBeGreaterThanOrEqual(bar + 10 - 1e-9);
      expect(s).toBeGreaterThanOrEqual(SMALLEST_SCALE);
    },
  );

  it('still draws the chairs at 1280 × 800', () => {
    const { s } = planFitOf(718, 720, hall, fitTop(CHOOSE_BOTTOM), ROOM_ADD_TOP.usual);

    expect(detailOf(s)).toBe('fit');
  });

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
