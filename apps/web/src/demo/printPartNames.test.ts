import { describe, expect, it } from 'vitest';

import {
  type Box,
  CHIP_LINE,
  chipBox,
  crosses,
  cuts,
  furnitureOf,
  grown,
  segmentsOf,
  sized,
  textWidth,
} from './printFeatures.ts';
import { cutHall, denseHall, middlePillarHall, partedHall } from './printKeyPlans.ts';
import {
  type PartPage,
  type Parts,
  MATCH_PT,
  matchBox,
  matchesOf,
  partsLayout,
} from './printParts.ts';
import type { Feature } from './roomFeatures.ts';

const A4 = [842, 595] as const;

function laid(parts: Parts) {
  if (parts.refused) throw new Error('refused');

  return parts;
}

function page(parts: { pages: PartPage[] }, letter: string): PartPage {
  return parts.pages.find((one) => one.cell.letter === letter)!;
}

const named = (one: PartPage) => one.chips.map((chip) => chip.id).sort();

function strips({ part, frame }: PartPage): Box[] {
  return [
    { ...frame, y1: part.y0 },
    { ...frame, y0: part.y1 },
    { ...frame, x1: part.x0 },
    { ...frame, x0: part.x1 },
  ].filter((one) => one.x1 - one.x0 > 0.5 && one.y1 - one.y0 > 0.5);
}

describe('a part page names the features it draws (sc-145401)', () => {
  const parts = laid(partsLayout(partedHall(), A4));

  it('keeps the 2 × 2 grid of the same 200 tables', () => {
    expect(parts.grid).toEqual([2, 2]);
  });

  it('names the Garden exit on the A|B edge on Part A and Part B, "Exit" over its name', () => {
    for (const letter of ['A', 'B']) {
      const one = page(parts, letter);
      const exit = one.chips.find((chip) => chip.id === 'g1')!;
      const box = chipBox(exit.x, exit.y, exit.w, exit.h);

      expect(exit.kind).toBe('exit');
      expect(exit.lines).toEqual(['Exit', 'Garden exit']);
      expect(exit.h).toBe(2 * CHIP_LINE + 3);
      expect(exit.fits).toBe(true);
      for (const match of one.matches) {
        expect(cuts([match.from, match.to], box)).toBe(false);
        expect(crosses(box, matchBox(match))).toBe(false);
      }
    }
    for (const letter of ['C', 'D']) expect(named(page(parts, letter))).not.toContain('g1');
  });

  it('prints "Exit" alone for an unnamed Exit, or one named "Exit", on one line', () => {
    const exit = (name: string): Feature => ({
      id: 'x',
      kind: 'exit',
      name,
      shape: 'rect',
      x: 0,
      y: 0,
      w: 200,
      l: 30,
      rot: 0,
    });

    for (const name of ['', '  ', 'Exit']) {
      expect(sized(exit(name)).lines).toEqual(['Exit']);
      expect(sized(exit(name)).h).toBe(CHIP_LINE + 3);
    }
  });

  it('names a feature on the A|B edge by the half inside each page’s part', () => {
    for (const letter of ['A', 'B']) {
      const one = page(parts, letter);
      const exit = one.chips.find((chip) => chip.id === 'g1')!;
      const box = chipBox(exit.x, exit.y, exit.w, exit.h);
      const middle = (box.x0 + box.x1) / 2;

      expect(middle >= one.part.x0 && middle <= one.part.x1).toBe(true);
    }
  });

  it('names an unnamed Bar wholly inside Part D by its kind’s word, on that page only', () => {
    expect(page(parts, 'D').chips.find((chip) => chip.id === 'g2')!.lines).toEqual(['Bar']);
    for (const letter of ['A', 'B', 'C']) expect(named(page(parts, letter))).not.toContain('g2');
  });

  it('greys a feature seen only past a match line, and leaves it unnamed', () => {
    const c = page(parts, 'C');

    expect(c.greyFeatures.map((one) => one.id)).toEqual(['g3']);
    expect(named(c)).not.toContain('g3');
    expect(named(page(parts, 'D'))).toContain('g3');
  });

  it('puts no name over a reference, its line, a match line’s name, the key plan or the key, nor in a strip', () => {
    for (const one of parts.pages) {
      const keyBox = {
        x0: one.key.x0,
        y0: one.key.y0,
        x1: one.key.x0 + one.key.w,
        y1: one.key.y0 + one.key.h,
      };

      for (const chip of one.chips) {
        const box = chipBox(chip.x, chip.y, chip.w, chip.h);

        expect(chip.fits).toBe(true);
        expect(one.refs.some((ref) => crosses(box, ref.box))).toBe(false);
        expect(one.refs.some((ref) => segmentsOf(ref.leader).some((line) => cuts(line, box)))).toBe(
          false,
        );
        expect(one.matches.some((match) => crosses(box, matchBox(match)))).toBe(false);
        expect(crosses(box, one.keyPlan)).toBe(false);
        expect(crosses(box, keyBox)).toBe(false);
        expect(strips(one).some((strip) => crosses(box, strip))).toBe(false);
      }
    }
  });

  it(
    'names a pillar in the 3 × 3 middle part off the plan, joined to it by a line and dot',
    { timeout: 60000 },
    () => {
      const nine = laid(partsLayout(middlePillarHall(), A4));
      const middle = page(nine, 'E');
      const pillar = middle.chips.find((chip) => chip.id === 'm1')!;
      const box = chipBox(pillar.x, pillar.y, pillar.w, pillar.h);

      expect(nine.grid).toEqual([3, 3]);
      expect(pillar.where).toBe('margin');
      expect(pillar.fits).toBe(true);
      expect(crosses(box, middle.frame)).toBe(false);
      expect(pillar.leader!.length).toBeGreaterThanOrEqual(2);
      for (const letter of 'ABCDFGHI') expect(named(page(nine, letter))).toEqual([]);
    },
  );

  it('leaves a plan in parts with no features as it was', () => {
    for (const one of laid(partsLayout(denseHall(), A4)).pages) {
      expect(one.chips).toEqual([]);
      expect(one.greyFeatures).toEqual([]);
    }
  });
});

describe('a match line’s name on the two-tables-on-a-cut plan, at each language’s width (sc-149337)', () => {
  const plan = cutHall();
  const parts = laid(partsLayout(plan, A4));
  /** The demo prints its English words (seatingWords.ts); these are the widths the product's es, fr and pt names take. */
  const words = [
    ['en', 'Part'],
    ['es', 'Parte'],
    ['fr', 'Partie'],
    ['pt', 'Parte'],
  ] as const;

  it.each(words)(
    'places every name in %s clear of the references and their lines, so the 2 × 2 grid holds',
    (_, word) => {
      const named = (letter: string) => `${word} ${letter}`;

      expect(parts.grid).toEqual([2, 2]);
      for (const one of parts.pages) {
        const solids = furnitureOf({ ...plan, items: one.own }, one.fit);
        const matches = matchesOf(one.cell, 2, 2, one.part, solids, one.refs, named);

        expect(matches).not.toBeNull();
        for (const match of matches!) {
          const half = (textWidth(named(match.letter), MATCH_PT) * 1.04) / 2 + 2;
          const box = grown(
            match.label.turn === 0
              ? {
                  x0: match.label.x - half,
                  y0: match.label.y - MATCH_PT / 2,
                  x1: match.label.x + half,
                  y1: match.label.y + MATCH_PT / 2,
                }
              : {
                  x0: match.label.x - MATCH_PT / 2,
                  y0: match.label.y - half,
                  x1: match.label.x + MATCH_PT / 2,
                  y1: match.label.y + half,
                },
            1,
          );

          expect(one.refs.some((ref) => crosses(box, ref.box))).toBe(false);
          expect(
            one.refs.some((ref) => segmentsOf(ref.leader).some((line) => cuts(line, box))),
          ).toBe(false);
        }
      }
    },
  );
});
