import { describe, expect, it } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { PAD_UNDER_TOOLS, fit } from './SeatingGeometry.ts';
import { VIEWS_HEIGHT } from './SeatingTokens.ts';
import { CAPTION_ROW, captionOnRow, padFor, rowPlace } from './roomCaption.ts';

const CAPTION = { w: 142, h: 18 };
/** The drawing on a 2560 × 1600 tablet on its side, at density 420 and at 320. */
const DENSE = { w: 412, h: 487, viewsEnd: 286, printStart: 313 };
const ROOMY = { w: 717, h: 679, viewsEnd: 285, printStart: 617 };
const ROOMS = [
  { name: 'Main hall', w: 2000, l: 1500 },
  { name: 'Main hall', w: 1500, l: 1500 },
  { name: 'Main hall', w: 1000, l: 3000 },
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

  it.each(ROOMS)('opens $w × $l with the caption between the tools and the wall', (room) => {
    for (const h of [CAPTION.h, 2 * CAPTION.h]) {
      const size = { w: CAPTION.w, h };
      const v = fit(DENSE.w, DENSE.h, room, padFor(h));
      const at = rowPlace(size, v, DENSE.w, null);

      expect(at.over).toBe(false);
      expect(at.top).toBeGreaterThan(tokens.spaceXl + VIEWS_HEIGHT);
      expect(at.top + h).toBeLessThan(v.oy);
      expect(at.left).toBeGreaterThanOrEqual(tokens.spaceXl);
      expect(at.left + size.w).toBeLessThanOrEqual(DENSE.w - tokens.spaceXl);
    }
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
    const v = fit(DENSE.w, DENSE.h, ROOMS[0]!, padFor(CAPTION.h));
    const at = rowPlace(CAPTION, v, DENSE.w, { top: 76, bottom: 194 });

    expect(at.top).toBe(194 + tokens.spaceXxs);
    expect(at.over).toBe(true);
  });
});
