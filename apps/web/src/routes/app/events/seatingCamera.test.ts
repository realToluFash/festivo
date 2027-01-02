import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import {
  ADD_STEP,
  CHOOSE_BOTTOM,
  ROOM_ADD_TOP,
  WALL_UNDER,
  fitAboveAdd,
  fitOf,
  fitTop,
  intoView,
  planFitOf,
  roomAddAt,
  useCamera,
} from './seatingCamera.ts';
import { CHAIRS_FROM_SCALE, SMALLEST_SCALE, percentOf } from './seatingDraw.ts';

describe('the view following keyboard focus (sc-4007)', () => {
  it('slides by the least distance that shows a box whole and clear of the bars, and not at all when it shows', () => {
    expect(intoView({ x0: 200, y0: 300, x1: 300, y1: 400 }, 718, 719)).toEqual([0, 0]);
    expect(intoView({ x0: 800, y0: 300, x1: 900, y1: 400 }, 718, 719)).toEqual([-206, 0]);
    expect(intoView({ x0: -400, y0: -50, x1: -300, y1: 50 }, 718, 719)).toEqual([424, 142]);
    expect(intoView({ x0: 100, y0: 600, x1: 200, y1: 700 }, 718, 719)).toEqual([0, -73]);
  });

  it('lines a box larger than the view up with its top or left edge', () => {
    expect(intoView({ x0: -900, y0: 300, x1: 900, y1: 400 }, 718, 719)).toEqual([924, 0]);
    expect(intoView({ x0: 200, y0: 500, x1: 300, y1: 1400 }, 718, 719)).toEqual([0, -408]);
  });

  it('slides a box out from under a floating bar by the shorter way that stays in view', () => {
    const smallMap = { x0: 534, y0: 499, x1: 706, y1: 639 };

    expect(intoView({ x0: 600, y0: 550, x1: 650, y1: 600 }, 718, 719, [smallMap])).toEqual([
      0, -109,
    ]);
    expect(intoView({ x0: 300, y0: 550, x1: 350, y1: 600 }, 718, 719, [smallMap])).toEqual([0, 0]);
  });
});

describe('a box larger than the view on one axis only (sc-57361)', () => {
  it('slides a row wider than the view up from under the small map, keeping its left edge', () => {
    const smallMap = { x0: 534, y0: 499, x1: 706, y1: 639 };

    expect(intoView({ x0: -900, y0: 550, x1: 900, y1: 600 }, 718, 719, [smallMap])).toEqual([
      924, -109,
    ]);
  });

  it('slides a box taller than the view sideways clear of a bar, keeping its top edge', () => {
    const bar = { x0: 24, y0: 200, x1: 80, y1: 500 };

    expect(intoView({ x0: 50, y0: 500, x1: 100, y1: 1400 }, 718, 719, [bar])).toEqual([38, -408]);
  });

  it('lines the box up with its top edge too when no pan up or down clears the bar', () => {
    const bar = { x0: 534, y0: 100, x1: 706, y1: 600 };

    expect(intoView({ x0: -900, y0: 300, x1: 900, y1: 400 }, 718, 719, [bar])).toEqual([924, -208]);
  });
});

describe('Fit the room, held to the zoom bar’s range (sc-57678)', () => {
  it('fits a 100 × 80 m room at 25%, its centre at the centre of the floor', () => {
    const fit = planFitOf(718, 719, { w: 10000, l: 8000 });

    expect(percentOf(fit.s)).toBe(25);
    expect(fit.ox + (10000 * fit.s) / 2).toBe(359);
    expect(fit.oy + (8000 * fit.s) / 2).toBe(359.5);
  });

  it('fits a 2 × 2 m room at 400%, whole and centred', () => {
    const fit = planFitOf(718, 719, { w: 200, l: 200 });

    expect(percentOf(fit.s)).toBe(400);
    expect(fit.ox + (200 * fit.s) / 2).toBe(359);
    expect(fit.oy + (200 * fit.s) / 2).toBe(359.5);
  });

  it('fits a room between 25% and 400% exactly as before', () => {
    expect(planFitOf(718, 719, { w: 2400, l: 1800 })).toEqual(
      fitOf(718, 719, { w: 2400, l: 1800 }),
    );
  });

  it('opens the plan on a 100 × 80 m room at 25%, and Fit the room comes back there', () => {
    const { result } = renderHook(() =>
      useCamera('sc-57678', { w: 10000, l: 8000 }, { w: 718, h: 719 }),
    );

    expect(percentOf(result.current.s)).toBe(25);
    expect(result.current.atSmallest).toBe(true);

    act(() => result.current.step(1));
    expect(percentOf(result.current.s)).toBeGreaterThan(25);

    act(() => result.current.fitRoom());
    expect(percentOf(result.current.s)).toBe(25);
    expect(result.current.atSmallest).toBe(true);
  });
});

describe("the opening view keeps the room's caption clear of the select bar (sc-115089)", () => {
  // The canvas at 1280 × 800 is 718 × 720; the caption is drawn from the top wall − 22 to − 7.
  const rooms = [
    { w: 2400, l: 1800 },
    { w: 4000, l: 1800 },
    { w: 1800, l: 2400 },
    { w: 1000, l: 3000 },
  ];

  it.each([CHOOSE_BOTTOM, 170])('puts the caption 10 px under a bar ending at %i px', (bottom) => {
    for (const room of rooms) {
      const { oy } = planFitOf(718, 720, room, fitTop(bottom));

      expect(oy - 22).toBeGreaterThanOrEqual(bottom + 10 - 1e-9);
    }
  });

  it("puts each room's walls where the demo has them", () => {
    const walls = (room: { w: number; l: number }) => {
      const { s, ox, oy } = planFitOf(718, 720, room, fitTop(CHOOSE_BOTTOM));

      return [ox, ox + room.w * s, oy, oy + room.l * s].map(Math.round);
    };

    expect(walls(rooms[0]!)).toEqual([39, 679, 156, 636]);
    expect(walls(rooms[1]!)).toEqual([16, 702, 242, 550]);
    expect(walls(rooms[2]!)).toEqual([179, 539, 156, 636]);
    expect(walls(rooms[3]!)).toEqual([279, 439, 156, 636]);
  });

  it('leaves the opening view as it was with no select bar', () => {
    expect(planFitOf(718, 720, rooms[0]!, fitTop(null))).toEqual(planFitOf(718, 720, rooms[0]!));
  });

  it('holds the view when the select bar comes with the first item, and Fit the room fits under it', () => {
    const room = { w: 2400, l: 1800 };
    const size = { w: 718, h: 720 };
    const { result, rerender } = renderHook(
      ({ bottom }: { bottom: number | null }) => useCamera('sc-115089', room, size, bottom),
      { initialProps: { bottom: null as number | null } },
    );
    const opened = planFitOf(718, 720, room);

    expect(result.current.oy).toBeCloseTo(opened.oy);

    rerender({ bottom: CHOOSE_BOTTOM });
    expect(result.current.s).toBeCloseTo(opened.s);
    expect(result.current.oy).toBeCloseTo(opened.oy);

    act(() => result.current.fitRoom());
    expect(result.current.oy).toBeCloseTo(156);
    expect(percentOf(result.current.s)).toBe(53);

    rerender({ bottom: null });
    expect(result.current.oy).toBeCloseTo(156);
    window.localStorage.clear();
  });
});

describe('the fitted room stands above Add to the room (sc-224520)', () => {
  const hall = { w: 2400, l: 1800 };
  const sheet = stylesheet(import.meta.dirname, 'seating.css');
  const narrow = mediaBlock('(width <= 40rem)', sheet.slice(sheet.indexOf('sc-91971')));
  const up = '.st-canvas.is-room-add-up';
  const crowded = `${up}:has(> .st-add.is-crowded)`;
  const px = (name: string, rule: string) =>
    Number(new RegExp(`(?:^|[;{\\s])${name}: (\\d+)px;`, 'u').exec(rule)?.[1]);

  it('takes the button’s top and the canvas’s gain from where the CSS puts them', () => {
    const features = stylesheet(import.meta.dirname, 'roomFeatures.css');

    expect(cssRule('.rf-add-pill', features)).toContain('height: var(--sizeHit);');
    expect(ROOM_ADD_TOP).toEqual({
      usual: px('bottom', cssRule('.rf-add', features)) + 44,
      zoomDown: px('--stRoomAdd', cssRule(up, narrow)) + 44,
      zoomUp: px('--stRoomAdd', cssRule(crowded, narrow)) + 44,
    });
    expect(ADD_STEP).toEqual({
      zoomDown: px('--stAddStep', cssRule(up, narrow)),
      zoomUp: px('--stAddStep', cssRule(crowded, narrow)),
    });
  });

  it('moves the button, its menu and its name step up together, and the small map and keys above them', () => {
    expect(cssRule(`${up} .rf-add`, narrow)).toContain('bottom: var(--stRoomAdd);');
    expect(cssRule(`${up} :is(.rf-menu, .rf-name)`, narrow)).toContain(
      'bottom: calc(var(--stRoomAdd) + 60px);',
    );
    expect(
      cssRule('.st-main .st-canvas.is-plan.is-room-add-up :is(.st-minimap, .st-keys)', narrow),
    ).toContain('bottom: calc(var(--stRoomAdd) + 56px);');
  });

  it.each([
    [1280, 718, 720, 124, roomAddAt(false, false), 51],
    [410, 378, 704, 276, roomAddAt(false, false), 29],
    [375, 343, 760, 276, roomAddAt(true, false), 26],
    [320, 288, 904, 382, roomAddAt(true, true), 25],
  ])(
    'at %i px, keeps the caption under the select bar and the room above the button',
    (_, w, h, bar, add, percent) => {
      const { s, oy } = fitAboveAdd(w, h - add.step, hall, fitTop(bar), add.top - add.step);

      expect(percentOf(s)).toBe(percent);
      expect(s).toBeGreaterThanOrEqual(SMALLEST_SCALE);
      expect(oy - 22).toBeGreaterThanOrEqual(bar + 10 - 1e-9);
      expect(oy + hall.l * s).toBeLessThanOrEqual(h - add.top + WALL_UNDER + 1e-9);
    },
  );

  it('still draws the chairs at 1280 × 800', () => {
    const { s } = fitAboveAdd(718, 720, hall, fitTop(CHOOSE_BOTTOM), ROOM_ADD_TOP.usual);

    expect(s).toBeGreaterThanOrEqual(CHAIRS_FROM_SCALE);
  });

  it('starts a room too tall for it at 25% at the top, under its caption', () => {
    const top = fitTop(276);
    const { s, oy } = fitAboveAdd(343, 704, { w: 2400, l: 6000 }, top, 110);

    expect(percentOf(s)).toBe(25);
    expect(oy).toBe(top);
  });

  it('fits again above the button after a zoom, and by the room alone with no button', () => {
    const size = { w: 343, h: 760 };
    const add = roomAddAt(true, false);
    const { result, rerender } = renderHook(
      ({ at }: { at: typeof add | null }) => useCamera('sc-224520', hall, size, 276, at),
      { initialProps: { at: add as typeof add | null } },
    );
    const opened = { s: result.current.s, oy: result.current.oy };

    act(() => result.current.step(1));
    expect(result.current.s).toBeGreaterThan(opened.s);
    act(() => result.current.fitRoom());
    expect({ s: result.current.s, oy: result.current.oy }).toEqual(opened);

    rerender({ at: null });
    expect(result.current.oy).toBe(planFitOf(343, 760, hall, fitTop(276)).oy);
    window.localStorage.clear();
  });
});
