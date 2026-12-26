import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { PAD_UNDER_TOOLS, SMALLEST_SCALE, fitRoom } from './seatingRoom.ts';
import { CAPTION_ROW, besideLeft, captionOnRow, padFor, rowPlace } from './seatingCaption.ts';

const TOOLS_HEIGHT = 56;

const CAPTION = { w: 142, h: 18 };
/** The drawing on a 2560 × 1600 tablet on its side, at density 420 and at 320. */
const DENSE = { w: 412, h: 487, viewsEnd: 286, printStart: 313 };
const ROOMY = { w: 717, h: 679, viewsEnd: 285, printStart: 617 };
/** DENSE's drawing as QA measured it with the text above it, in English and in Portuguese (#211026). */
const ENGLISH_H = 374;
const PORTUGUESE_H = 354;
const ROOMS = [
  { widthCm: 2000, lengthCm: 1500 },
  { widthCm: 1500, lengthCm: 1500 },
  { widthCm: 1000, lengthCm: 2000 },
];

describe('the room caption and Print (sc-208108)', () => {
  it('stays beside the view switch where the whole caption fits before Print', () => {
    expect(captionOnRow(CAPTION, ROOMY.viewsEnd, ROOMY.printStart)).toBeNull();
  });

  it('takes its own row where Print leaves it too little room', () => {
    expect(captionOnRow(CAPTION, DENSE.viewsEnd, DENSE.printStart)).toBe(CAPTION);
  });

  it('changes over at the width its card needs', () => {
    const needs = CAPTION.w + 2 * tokens.spaceSm + 2 * tokens.spaceMd;

    expect(captionOnRow(CAPTION, 200, 200 + needs)).toBeNull();
    expect(captionOnRow(CAPTION, 200, 199 + needs)).toBe(CAPTION);
  });

  it('decides nothing before all three are measured', () => {
    expect(captionOnRow(null, 286, 313)).toBeNull();
    expect(captionOnRow(CAPTION, 0, 313)).toBeNull();
    expect(captionOnRow(CAPTION, 286, 0)).toBeNull();
  });

  it('leaves the opening view as it was where there is no row', () => {
    expect(padFor(null)).toBe(PAD_UNDER_TOOLS);
  });

  it.each(ROOMS)(
    'opens $widthCm × $lengthCm with the caption between the tools and the wall',
    (room) => {
      for (const h of [CAPTION.h, 2 * CAPTION.h]) {
        const size = { w: CAPTION.w, h };
        const v = fitRoom(DENSE, room, padFor(h));
        const at = rowPlace(size, v, DENSE.w, null);

        expect(at.over).toBe(false);
        expect(at.top).toBeGreaterThan(tokens.spaceXl + TOOLS_HEIGHT);
        expect(at.top + h).toBeLessThan(v.oy);
        expect(at.left).toBeGreaterThanOrEqual(tokens.spaceXl);
        expect(at.left + size.w).toBeLessThanOrEqual(DENSE.w - tokens.spaceXl);
      }
    },
  );

  it.each([
    { h: ENGLISH_H, widthCm: 2000, lengthCm: 1500 },
    { h: PORTUGUESE_H, widthCm: 2000, lengthCm: 1500 },
    { h: ENGLISH_H, widthCm: 2400, lengthCm: 1800 },
    { h: PORTUGUESE_H, widthCm: 2400, lengthCm: 1800 },
  ])(
    'opens $widthCm × $lengthCm at 25% or more with the caption above the wall in a drawing $h high',
    ({ h, ...room }) => {
      const pad = padFor(CAPTION.h);
      const v = fitRoom({ w: DENSE.w, h }, room, pad);

      expect(v.s).toBeGreaterThanOrEqual(SMALLEST_SCALE);
      expect(v.oy).toBeCloseTo(pad[0]);
      expect(v.oy + room.lengthCm * v.s).toBeLessThanOrEqual(h);
      expect(rowPlace(CAPTION, v, DENSE.w, null).over).toBe(false);
    },
  );

  it.each([ENGLISH_H, PORTUGUESE_H])(
    'holds the caption on its card over the wall of a room too long for a drawing %d high',
    (h) => {
      const v = fitRoom({ w: DENSE.w, h }, { widthCm: 1000, lengthCm: 3000 }, padFor(CAPTION.h));
      const at = rowPlace(CAPTION, v, DENSE.w, null);

      expect(at.over).toBe(true);
      expect(at.top).toBe(CAPTION_ROW);
      expect(at.top).toBeGreaterThan(v.oy);
    },
  );

  it('slides a longer room up to the centre with no jump', () => {
    const pad = padFor(CAPTION.h);
    const box = { w: DENSE.w, h: ENGLISH_H };
    const at = (lengthCm: number) => fitRoom(box, { widthCm: 1000, lengthCm }, pad).oy;
    const step = 10 * SMALLEST_SCALE;

    for (let cm = 1600; cm < 3600; cm += 10) {
      expect(at(cm) - at(cm + 10), `${cm} cm`).toBeGreaterThanOrEqual(0);
      expect(at(cm) - at(cm + 10), `${cm} cm`).toBeLessThanOrEqual(step + 1e-9);
    }
    expect(at(3600)).toBeCloseTo((pad[0] + ENGLISH_H - pad[2] - 3600 * SMALLEST_SCALE) / 2);
  });

  it('opens a room limited by its height with no card, however the height rounds', () => {
    const room = { widthCm: 1000, lengthCm: 1500 };
    for (let px = 1000; px <= 1500; px += 1) {
      const v = fitRoom({ w: DENSE.w, h: px / 2.625 }, room, padFor(CAPTION.h));

      expect(rowPlace(CAPTION, v, DENSE.w, null).over, `${px} px`).toBe(false);
    }
  });

  it('stays between the view switch and Print wherever the plan is moved', () => {
    const card = CAPTION.w + 2 * tokens.spaceSm;
    const first = ROOMY.viewsEnd + tokens.spaceMd;
    const last = ROOMY.printStart - tokens.spaceMd - card;

    expect(besideLeft(CAPTION, 16, ROOMY.viewsEnd, ROOMY.printStart)).toBe(first);
    expect(besideLeft(CAPTION, 350, ROOMY.viewsEnd, ROOMY.printStart)).toBe(350);
    expect(besideLeft(CAPTION, 550, ROOMY.viewsEnd, ROOMY.printStart)).toBe(last);
    expect(besideLeft(null, 550, ROOMY.viewsEnd, ROOMY.printStart)).toBe(first);
  });

  it('holds the caption whole on its card once the plan is moved under the tools', () => {
    for (const ox of [-900, 40, 900]) {
      const at = rowPlace(CAPTION, { s: 0.5, ox, oy: -300 }, DENSE.w, null);

      expect(at.over).toBe(true);
      expect(at.top).toBe(CAPTION_ROW);
      expect(at.left).toBeGreaterThanOrEqual(tokens.spaceXl);
      expect(at.left + CAPTION.w + 2 * tokens.spaceSm).toBeLessThanOrEqual(
        DENSE.w - tokens.spaceXl,
      );
    }
  });

  it('goes under a message bar that takes its row', () => {
    const v = fitRoom(DENSE, ROOMS[0]!, padFor(CAPTION.h));
    const at = rowPlace(CAPTION, v, DENSE.w, { top: 76, bottom: 194 });

    expect(at.top).toBe(194 + tokens.spaceXxs);
    expect(at.over).toBe(true);
  });
});
