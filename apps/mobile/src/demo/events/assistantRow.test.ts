import { describe, expect, it } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { assistantTopWidth, assistantUnderAt, PILL_FIT_SIDE } from './assistantRow.ts';

/** On its own row the pill draws `tokens.spaceXxl` sides, on the top row PILL_FIT_SIDE. */
const drawnOn = (topWidth: number, ownRow: boolean) =>
  ownRow ? topWidth - 2 * (PILL_FIT_SIDE - tokens.spaceXxl) : topWidth;

/** Lays the header out until Assistant's row stops changing, as the frame does on each layout; the rows it took. */
function settle({ room, back, top }: { room: number; back: number; top: number }): boolean[] {
  const rows: boolean[] = [];
  let ownRow = false;
  for (let pass = 0; pass < 6; pass += 1) {
    const next = assistantUnderAt({
      room,
      sides: tokens.spaceXxl,
      back,
      measured: drawnOn(top, ownRow),
      ownRow,
    });
    rows.push(next);
    if (next === ownRow && pass > 0) break;
    ownRow = next;
  }

  return rows;
}

describe('Assistant takes its own row once and stays there (sc-3983, #7553)', () => {
  const back = 120;
  const top = 130;
  /** The room where Back, Assistant on the top row and the bell exactly fit. */
  const fits = 2 * tokens.spaceXxl + back + tokens.spaceSm + top + tokens.spaceSm + tokens.sizeHit;

  it('counts Assistant at its top-row width whichever row it was measured on', () => {
    expect(assistantTopWidth(drawnOn(top, true), true)).toBe(top);
    expect(assistantTopWidth(top, false)).toBe(top);
    expect(assistantTopWidth(0, true)).toBe(0);
  });

  it.each([1, 2, 3, 4])(
    'settles under when the top row is %i pt short, rather than flipping',
    (over) => {
      const rows = settle({ room: fits - over, back, top });

      expect(rows.at(-1)).toBe(true);
      expect(rows.slice(1).every(Boolean)).toBe(true);
      expect(rows.length).toBeLessThan(6);
    },
  );

  it('stays on the top row where it fits', () => {
    expect(settle({ room: fits, back, top })).toEqual([false, false]);
  });
});
