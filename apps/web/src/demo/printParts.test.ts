import { describe, expect, it } from 'vitest';

import { LEAST_PT, sheetLayout } from './printKey.ts';
import { LONG_ROOM, SMALL_ROOM, addedTables, denseHall, gridHall } from './printKeyPlans.ts';
import { type Parts, partsLayout, pixelsOf, pngNames } from './printParts.ts';

const A4 = [842, 595] as const;
const LETTER = [792, 612] as const;

function laid(parts: Parts) {
  if (parts.refused) throw new Error('refused');

  return parts;
}

describe('a floor plan on several pages (sc-124567)', () => {
  const cases = [
    { name: '200 tables in 60 × 40 m, A4', plan: denseHall(), paper: A4, grid: [2, 2] },
    { name: '200 tables in 60 × 40 m, Letter', plan: denseHall(), paper: LETTER, grid: [2, 2] },
    {
      name: '200 tables in 40 × 26 m',
      plan: addedTables(SMALL_ROOM, 200),
      paper: A4,
      grid: [2, 1],
    },
    { name: '120 tables in 60 × 20 m', plan: addedTables(LONG_ROOM, 120), paper: A4, grid: [2, 1] },
    { name: 'tables 1.9 m apart', plan: gridHall(190), paper: A4, grid: [3, 2] },
    { name: 'tables 1.8 m apart', plan: gridHall(180), paper: A4, grid: [3, 3] },
  ] as const;

  for (const { name, plan, paper, grid } of cases) {
    describe(name, () => {
      const parts = laid(partsLayout(plan, paper));
      const one = sheetLayout(plan, paper);

      it('is a plan the one-page keyed sheet refuses, the only way into parts', () => {
        expect(one.key).not.toBeNull();
        expect(one.key!.fits && one.refs!.every((ref) => ref.fits)).toBe(false);
      });

      it(`takes the ${grid.join(' × ')} grid, the room's longer side taking the larger count`, () => {
        expect(parts.grid).toEqual(grid);
      });

      it('gives every item to exactly one part, with its reference and key row on that page', () => {
        const ids = plan.items.map((item) => item.id).sort();
        const owned = parts.pages.flatMap((page) => page.own.map((item) => item.id)).sort();
        const referenced = parts.pages.flatMap((page) => page.refs.map((ref) => ref.id)).sort();
        const keyed = parts.pages.flatMap((page) => page.key.rows.map((row) => row.id)).sort();

        expect(owned).toEqual(ids);
        expect(referenced).toEqual(ids);
        expect(keyed).toEqual(ids);
        for (const page of parts.pages) {
          const own = new Set(page.own.map((item) => item.id));

          expect(page.refs.every((ref) => own.has(ref.id) && ref.fits)).toBe(true);
          expect(page.grey.some((item) => own.has(item.id))).toBe(false);
        }
      });

      it('draws every part page at one scale, nothing under 7 pt', () => {
        expect(new Set(parts.pages.map((page) => page.fit.s)).size).toBe(1);
        expect(parts.px).toBeGreaterThanOrEqual(LEAST_PT);
        expect(parts.pages.every((page) => page.refs.every((ref) => ref.px >= LEAST_PT))).toBe(
          true,
        );
      });

      it('turns a page landscape when its part is at least as wide as long', () => {
        const [cols, rows] = parts.grid;
        const wide = plan.room!.w / cols >= plan.room!.l / rows;

        for (const page of parts.pages) expect(page.size[0] >= page.size[1]).toBe(wide);
      });

      it('names a match line on each shared edge, and letters the parts in reading order', () => {
        const [cols, rows] = parts.grid;

        parts.pages.forEach((page, at) => {
          const col = at % cols;
          const row = Math.floor(at / cols);
          const shared =
            Number(col > 0) + Number(col < cols - 1) + Number(row > 0) + Number(row < rows - 1);

          expect(page.cell.letter).toBe(String.fromCharCode(65 + at));
          expect(page.matches).toHaveLength(shared);
        });
      });
    });
  }

  it('puts the 3 × 3 middle part between four match lines', () => {
    const parts = laid(partsLayout(gridHall(180), A4));
    const middle = parts.pages[4]!;

    expect(middle.cell.letter).toBe('E');
    expect(middle.matches.map((match) => match.letter).sort()).toEqual(['B', 'D', 'F', 'H']);
  });

  it('turns a side match line’s name to read upward on either edge', () => {
    const middle = laid(partsLayout(gridHall(180), A4)).pages[4]!;
    const turnOf = (letter: string) =>
      middle.matches.find((match) => match.letter === letter)!.label.turn;

    expect([turnOf('B'), turnOf('H')]).toEqual([0, 0]);
    expect([turnOf('D'), turnOf('F')]).toEqual([-90, -90]);
  });

  it('gives an item on the edge between two parts to the earlier letter', () => {
    const plan = addedTables(SMALL_ROOM, 200);
    const parts = laid(partsLayout(plan, A4));
    const first = plan.items.find((item) => item.name === 'Table 1')!;

    expect(first.x).toBe(SMALL_ROOM.w / 2);
    expect(parts.pages[0]!.own).toContain(first);
    expect(parts.pages[1]!.grey).toContain(first);
  });

  it('refuses a plan that 9 parts cannot label', () => {
    expect(partsLayout(gridHall(160), A4).refused).toBe(true);
  });

  it('names each PNG in the .zip by what it shows, at 300 dpi', () => {
    const parts = laid(partsLayout(denseHall(), A4));

    expect(pngNames('Ada’s wedding', parts)).toEqual([
      'Ada’s wedding – Floor plan – Overview.png',
      'Ada’s wedding – Floor plan – Part A.png',
      'Ada’s wedding – Floor plan – Part B.png',
      'Ada’s wedding – Floor plan – Part C.png',
      'Ada’s wedding – Floor plan – Part D.png',
    ]);
    expect(pixelsOf(A4)).toEqual([3508, 2480]);
    expect(pixelsOf(LETTER)).toEqual([3300, 2550]);
  });
});
