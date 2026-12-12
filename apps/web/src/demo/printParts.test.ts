import { describe, expect, it } from 'vitest';

import {
  type Box,
  type Solid,
  crosses,
  cuts,
  furnitureOf,
  grown,
  hits,
  segmentsOf,
} from './printFeatures.ts';
import { type Ref, LEAST_PT, refused, sheetLayout, tooNear } from './printKey.ts';
import {
  LONG_ROOM,
  SMALL_ROOM,
  addedTables,
  cutHall,
  denseHall,
  gridHall,
} from './printKeyPlans.ts';
import {
  type Match,
  type PartPage,
  type Parts,
  ALONG,
  BLEED,
  matchBox,
  matchesOf,
  partsLayout,
  pixelsOf,
  pngNames,
  scaledBox,
} from './printParts.ts';
import { bounds } from './seating.ts';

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
    { name: 'two tables on a cut, A4', plan: cutHall(), paper: A4, grid: [2, 2] },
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
        expect(refused(one)).toBe(true);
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

      it('keeps two references that share a line half the reference size apart (sc-158577)', () => {
        for (const page of parts.pages)
          page.refs.forEach((ref, at) =>
            page.refs.slice(at + 1).forEach((other) => {
              const share = ref.box.y0 < other.box.y1 && other.box.y0 < ref.box.y1;
              const gap = Math.max(other.box.x0 - ref.box.x1, ref.box.x0 - other.box.x1);

              if (share) expect(gap).toBeGreaterThanOrEqual(ref.px / 2);
            }),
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

  it('puts the 3 × 3 middle part between four match lines', { timeout: 60000 }, () => {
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

describe('how near two references may sit (sc-158577)', () => {
  const at = (x0: number, y0: number, w = 6, h = 7.2): Box => ({ x0, y0, x1: x0 + w, y1: y0 + h });

  it('holds two references that share a line to half the reference size: 5 pt at 10 pt, 3.5 pt at 7 pt', () => {
    expect(tooNear(at(0, 0), at(10.9, 1.5), 10)).toBe(true);
    expect(tooNear(at(0, 0), at(11, 1.5), 10)).toBe(false);
    expect(tooNear(at(0, 0, 4, 5), at(7.4, 4.9, 4, 5), 7)).toBe(true);
    expect(tooNear(at(0, 0, 4, 5), at(7.5, 4.9, 4, 5), 7)).toBe(false);
  });

  it('leaves a reference wholly above or below another to the 1 pt it keeps from everything', () => {
    expect(tooNear(at(0, 0), at(1, 8.2), 10)).toBe(false);
    expect(tooNear(at(0, 8.2), at(1, 0), 10)).toBe(false);
  });
});

describe('a table on the cut between two parts (sc-149337)', () => {
  const plan = cutHall();
  const parts = laid(partsLayout(plan, A4));
  const pageOf = (letter: string) => parts.pages.find((page) => page.cell.letter === letter)!;

  it('owns Table 201 in Part A and Table 202 in Part B, each reaching more than the strip past its cut', () => {
    const a = pageOf('A');
    const b = pageOf('B');
    const t201 = scaledBox(bounds(a.own.find((item) => item.id === 'q201')!), a.fit);
    const t202 = scaledBox(bounds(b.own.find((item) => item.id === 'q202')!), b.fit);

    expect(t201.x1 - a.part.x1).toBeGreaterThan(BLEED);
    expect(t202.y1 - b.part.y1).toBeGreaterThan(BLEED);
    expect(pageOf('B').grey.map((item) => item.id)).toContain('q201');
    expect(pageOf('D').grey.map((item) => item.id)).toContain('q202');
  });

  it('keeps every reference 1 pt inside its own part at a match line, beside a table on a cut and lined to it', () => {
    for (const page of parts.pages) {
      const { part, frame } = page;

      for (const ref of page.refs) {
        if (frame.x0 < part.x0) expect(ref.box.x0).toBeGreaterThanOrEqual(part.x0 + 1);
        if (frame.y0 < part.y0) expect(ref.box.y0).toBeGreaterThanOrEqual(part.y0 + 1);
        if (frame.x1 > part.x1) expect(ref.box.x1).toBeLessThanOrEqual(part.x1 - 1);
        if (frame.y1 > part.y1) expect(ref.box.y1).toBeLessThanOrEqual(part.y1 - 1);
      }
    }
    for (const [letter, id] of [
      ['A', 'q201'],
      ['B', 'q202'],
    ] as const) {
      const ref = pageOf(letter).refs.find((one) => one.id === id)!;

      expect(ref.inside).toBe(false);
      expect(ref.leader).not.toBeNull();
    }
  });

  it('keeps 1 pt between a reference and its match line, on an upright cut and a level one (sc-155551)', () => {
    const c = pageOf('C');
    const a = pageOf('A');
    const t171 = c.refs.find((one) => one.id === 'q171')!;
    const t5 = a.refs.find((one) => one.id === 'q5')!;

    expect(c.part.x1 - t171.box.x1).toBeGreaterThanOrEqual(1);
    expect(a.part.y1 - t5.box.y1).toBeGreaterThanOrEqual(1);
    expect(parts.pages).toHaveLength(4);
  });

  it('never lays a match line’s name over a reference or a reference’s line', () => {
    for (const page of parts.pages) {
      const lines = page.refs.flatMap((ref) => segmentsOf(ref.leader));

      for (const match of page.matches) {
        const name = matchBox(match);

        expect(page.refs.some((ref) => crosses(name, ref.box))).toBe(false);
        expect(lines.some((segment) => cuts(segment, name))).toBe(false);
      }
    }
  });

  it('cuts a part’s own items off at the strip’s outer edge, and leaves an outer wall as it was', () => {
    for (const page of parts.pages) {
      const { part, frame, reach, size } = page;

      expect(reach.x0).toBe(frame.x0 < part.x0 ? frame.x0 - 2 : 0);
      expect(reach.y0).toBe(frame.y0 < part.y0 ? frame.y0 - 2 : 0);
      expect(reach.x1).toBe(frame.x1 > part.x1 ? frame.x1 + 2 : size[0]);
      expect(reach.y1).toBe(frame.y1 > part.y1 ? frame.y1 + 2 : size[1]);
    }
    const a = pageOf('A');
    const t201 = scaledBox(bounds(a.own.find((item) => item.id === 'q201')!), a.fit);

    expect(t201.x1).toBeGreaterThan(a.reach.x1);
  });

  it('labels each table on exactly one page and keys it in exactly one key', () => {
    const ids = plan.items.map((item) => item.id).sort();

    expect(parts.pages.flatMap((page) => page.refs.map((ref) => ref.id)).sort()).toEqual(ids);
    expect(parts.pages.flatMap((page) => page.key.rows.map((row) => row.id)).sort()).toEqual(ids);
  });
});

describe('where a match line’s name sits along its edge (sc-149337)', () => {
  const cell = { letter: 'A', col: 0, row: 0, box: { x0: 0, y0: 0, x1: 3000, y1: 4000 } };
  const part = { x0: 100, y0: 100, x1: 300, y1: 500 };
  const at = (t: number) => part.y0 + (part.y1 - part.y0) * t;
  const ref = (box: Box, leader: Ref['leader'] = null): Ref => ({
    id: 'r',
    text: '1',
    x: box.x0,
    y: box.y0,
    px: 8,
    box,
    inside: false,
    fits: true,
    leader,
  });
  const lineAt = (t: number) =>
    ref({ x0: 150, y0: at(t) - 4, x1: 160, y1: at(t) + 4 }, [
      [160, at(t)],
      [part.x1 + BLEED, at(t)],
    ]);
  const seatAt = (t: number): Solid => ({ round: true, x: part.x1 + BLEED / 2, y: at(t), r: 3 });
  const spotOf = (refs: Ref[], solids: Solid[] = []) => {
    const matches = matchesOf(cell, 2, 1, part, solids, refs);

    return matches == null ? null : (matches[0]!.label.y - part.y0) / (part.y1 - part.y0);
  };

  it('sits at the edge’s middle when nothing is there', () => {
    expect(spotOf([])).toBeCloseTo(0.5);
  });

  it('slides past a reference’s line, or a reference, to the next spot in ALONG’s order', () => {
    expect(ALONG.slice(0, 3)).toEqual([0.5, 0.4, 0.6]);
    expect(spotOf([lineAt(0.5)])).toBeCloseTo(0.4);
    expect(spotOf([lineAt(0.5), lineAt(0.4)])).toBeCloseTo(0.6);
    expect(spotOf([ref({ x0: 304, y0: at(0.5) - 4, x1: 312, y1: at(0.5) + 4 })])).toBeCloseTo(0.4);
  });

  it('prefers a spot clear of the part’s own seats too, among those clear of the labels', () => {
    expect(spotOf([lineAt(0.5)], [seatAt(0.4)])).toBeCloseTo(0.6);
  });

  it('takes the first spot clear of the labels when every one of them has a seat under it', () => {
    expect(spotOf([lineAt(0.5)], ALONG.map(seatAt))).toBeCloseTo(0.4);
    expect(spotOf([], ALONG.map(seatAt))).toBeCloseTo(0.5);
  });

  it('passes the grid over only when no spot along the edge is clear of the labels', () => {
    const along = ref({ x0: 150, y0: 296, x1: 160, y1: 304 }, [
      [part.x1 + BLEED / 2, part.y0 - 10],
      [part.x1 + BLEED / 2, part.y1 + 10],
    ]);

    expect(matchesOf(cell, 2, 1, part, ALONG.map(seatAt), [along])).toBeNull();
  });
});

describe('a match line’s name over seats on the 1.9 m grid (sc-149337)', () => {
  const plan = gridHall(190);

  it(
    'keeps main’s 3 × 2, each name at the first spot clear of the labels where every such spot has a seat',
    { timeout: 60000 },
    () => {
      const parts = laid(partsLayout(plan, A4));
      const seated: string[] = [];

      expect(parts.grid).toEqual([3, 2]);
      for (const page of parts.pages) {
        const solids = furnitureOf({ ...plan, items: page.own }, page.fit);

        for (const match of page.matches) {
          const spots = spotsOf(page, match);
          const clear = spots.filter((box) => !labelled(page, box));

          expect(clear.length).toBeGreaterThan(0);
          if (clear.every((box) => solids.some((solid) => hits(box, solid)))) {
            seated.push(`${page.cell.letter} ${match.side}`);
            expect(matchBox(match)).toEqual(clear[0]);
          }
        }
      }
      expect(seated).toEqual(['A bottom', 'B bottom', 'C bottom']);
    },
  );
});

function spotsOf(page: PartPage, match: Match): Box[] {
  const off = BLEED / 2;
  const level = match.side === 'top' ? -off : match.side === 'bottom' ? off : 0;
  const across = match.side === 'left' ? -off : match.side === 'right' ? off : 0;

  return ALONG.map((t) =>
    matchBox({
      ...match,
      label: {
        ...match.label,
        x: match.from[0] + (match.to[0] - match.from[0]) * t + across,
        y: match.from[1] + (match.to[1] - match.from[1]) * t + level,
      },
    }),
  );
}

function labelled(page: PartPage, box: Box): boolean {
  const wide = grown(box, 1);

  return (
    page.refs.some((ref) => crosses(wide, ref.box)) ||
    page.refs.some((ref) => segmentsOf(ref.leader).some((line) => cuts(line, wide)))
  );
}
