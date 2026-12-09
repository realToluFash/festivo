import { describe, expect, it } from 'vitest';

import {
  BESIDE_MOST,
  type Box,
  boxedPillar,
  type Fit,
  CHIP_MOST,
  apart,
  besideClear,
  between,
  chipLines,
  cornerPillar,
  LONG_NAMES,
  PLAN_FOOT,
  PRINTABLE,
  crosses,
  crowded,
  cuts,
  densePlan,
  edgePillar,
  featureBox,
  floorFit,
  furnitureOf,
  hits,
  grown,
  hasMarks,
  hemmedPillar,
  labelsOf,
  longNames,
  lowExits,
  uncovered,
  meets,
  overrun,
  placeChips,
  plainPillar,
  printFit,
  printLayout,
  printedRoom,
  scaleBar,
  segmentsOf,
  spacePillar,
  SECTION_PITCH,
  spacedRoom,
  spacesOf,
  textWidth,
  turnedOval,
  wallsOf,
  widePlan,
  withSpaces,
} from './printFeatures.ts';
import { sheetLayout } from './printKey.ts';
import { CHAIR_R, type Plan, isTable, samplePlan } from './seating.ts';

const A4: readonly [number, number] = [842, 595];
const LETTER: readonly [number, number] = [792, 612];
const PLANS: Readonly<Record<string, () => Plan>> = {
  printedRoom,
  withSpaces,
  turnedOval,
  longNames,
  crowded,
  hemmedPillar,
  edgePillar,
  cornerPillar,
  densePlan,
  widePlan,
  lowExits,
  spacePillar,
  spaceTaken: () => spacePillar(undefined, true),
  plainPillar,
  boxedPillar,
};

function chipBox(chip: { x: number; y: number; w: number; h: number }): Box {
  return {
    x0: chip.x - chip.w / 2,
    y0: chip.y - chip.h / 2,
    x1: chip.x + chip.w / 2,
    y1: chip.y + chip.h / 2,
  };
}

/** Whether some 1 pt square of the feature that no word touches has a band to the chip with no word in it. */
function seenFrom(chip: Box, own: Box, words: readonly Box[]): boolean {
  const near = words.filter((word) => crosses(word, grown(own, 60)));
  const starts = (lo: number, hi: number, edges: number[]) =>
    [
      ...Array.from({ length: Math.floor((hi - lo) / 0.5) + 1 }, (_, i) => lo + i * 0.5),
      ...edges,
      hi - 1,
    ].filter((at) => at >= lo && at + 1 <= hi);
  const xs = starts(
    own.x0,
    own.x1,
    near.flatMap((word) => [word.x1, word.x0 - 1]),
  );
  const ys = starts(
    own.y0,
    own.y1,
    near.flatMap((word) => [word.y1, word.y0 - 1]),
  );

  return xs.some((x) =>
    ys.some((y) => {
      const square = { x0: x, y0: y, x1: x + 1, y1: y + 1 };

      return (
        near.every((word) => !crosses(square, word)) &&
        near.every((word) => !crosses(between(chip, square), word))
      );
    }),
  );
}

function chipsOn(plan: Plan, size = A4) {
  return placeChips(plan, printFit(plan, size));
}

describe('the room’s features on the printed floor plan (sc-110753)', () => {
  it('names each of the six kinds, an unnamed one by its kind’s word and an Exit by "Exit"', () => {
    for (const size of [A4, LETTER]) {
      const words = Object.fromEntries(
        chipsOn(printedRoom(), size).map((chip) => [chip.id, chip.lines.join(' ')]),
      );

      expect(words).toEqual({
        f1: 'Stage',
        f2: 'Dance floor',
        f3: 'Bar',
        f4: 'Exit',
        f5: 'Exit',
        f6: 'Pillar',
        f7: 'Cake table',
      });
    }
  });

  it('never covers a table’s name or count, nor another name, on A4 or Letter', () => {
    for (const [name, make] of Object.entries(PLANS))
      for (const size of [A4, LETTER]) {
        const plan = make();
        const fit = printFit(plan, size);
        const labels = labelsOf(plan, fit);
        const chips = placeChips(plan, fit);

        expect(chips, name).toHaveLength(plan.features?.length ?? 0);
        for (const chip of chips) {
          const box = chipBox(chip);

          expect(
            labels.filter((label) => crosses(box, label.box)).map((label) => label.text),
            `${name} ${chip.id}`,
          ).toEqual([]);
          expect(box.x0, `${name} ${chip.id}`).toBeGreaterThanOrEqual(PRINTABLE);
          expect(box.x1, `${name} ${chip.id}`).toBeLessThanOrEqual(size[0] - PRINTABLE);
          expect(box.y0, `${name} ${chip.id}`).toBeGreaterThanOrEqual(fit.oy);
          expect(box.y1, `${name} ${chip.id}`).toBeLessThanOrEqual(size[1] - PLAN_FOOT + 12);
          expect(chip.fits, `${name} ${chip.id}`).toBe(true);
        }
        chips.forEach((one, i) =>
          chips.slice(i + 1).forEach((two) => {
            expect(crosses(chipBox(one), chipBox(two)), `${name} ${one.id} ${two.id}`).toBe(false);
          }),
        );
      }
  });

  it('runs a margin name’s line clear of every table’s name and count, every other name and every other line', () => {
    let lines = 0;

    for (const [name, make] of Object.entries(PLANS))
      for (const size of [A4, LETTER]) {
        const plan = make();
        const fit = printFit(plan, size);
        const labels = labelsOf(plan, fit);
        const chips = placeChips(plan, fit);

        for (const chip of chips)
          for (const line of segmentsOf(chip.leader)) {
            lines += 1;
            expect(
              labels.filter((label) => cuts(line, label.box)).map((label) => label.text),
              `${name} ${chip.id}`,
            ).toEqual([]);
            expect(
              chips
                .filter((other) => other !== chip && cuts(line, chipBox(other)))
                .map((other) => other.id),
              `${name} ${chip.id}`,
            ).toEqual([]);
            for (const other of chips.filter((one) => one !== chip))
              for (const theirs of segmentsOf(other.leader))
                expect(meets(line, theirs), `${name} ${chip.id} ${other.id}`).toBe(false);
          }
      }
    expect(lines).toBeGreaterThan(0);
  });

  it('draws a long room smaller and centred when its margin has no room for a name, and keeps the name 12 pt', () => {
    const plan = widePlan();
    const room = plan.room!;
    const full = floorFit(room, A4);
    const narrow = placeChips(plan, full).find((chip) => chip.id === 'h2')!;

    expect(narrow.where).toBe('margin');
    expect(narrow.x + narrow.w / 2).toBeGreaterThan(A4[0] - PRINTABLE);

    const fit = printFit(plan, A4);
    const exit = placeChips(plan, fit).find((chip) => chip.id === 'h2')!;

    expect(fit.s).toBeLessThan(full.s);
    expect(fit.ox).toBeCloseTo((A4[0] - room.w * fit.s) / 2);
    expect(exit.where).toBe('margin');
    expect(exit.lines).toEqual(['Exit']);
    expect(exit.leader).not.toBeNull();
    expect(exit.x - exit.w / 2).toBeGreaterThan(fit.ox + room.w * fit.s);
    expect(exit.x + exit.w / 2).toBeLessThanOrEqual(A4[0] - PRINTABLE);
  });

  it('stacks margin names up their margin rather than below the plan, clear of the 5 m bar', () => {
    for (const size of [A4, LETTER]) {
      const plan = lowExits();
      const { fit, chips } = printLayout(plan, size);
      const walls = wallsOf(plan.room!, fit);
      const foot = walls.y1;
      const { box: bar } = scaleBar(fit, walls);

      expect(chips).toHaveLength(6);
      for (const chip of chips) {
        expect(chip.y + chip.h / 2, chip.id).toBeLessThanOrEqual(foot + 12);
        expect(crosses(chipBox(chip), bar), chip.id).toBe(false);
        for (const line of segmentsOf(chip.leader)) expect(cuts(line, bar), chip.id).toBe(false);
      }
    }
    expect(chipsOn(lowExits()).filter((chip) => chip.where === 'margin').length).toBeGreaterThan(1);
  });

  it('draws the 5 m bar and its label inside the box margin names keep clear of', () => {
    for (const plan of [lowExits(), widePlan(), samplePlan()]) {
      const { fit } = printLayout(plan, A4);
      const walls = wallsOf(plan.room!, fit);
      const { bar, label, box } = scaleBar(fit, walls);

      expect(bar.w).toBeCloseTo(500 * fit.s);
      expect(label.text).toBe('5 m');
      expect(bar.x).toBeGreaterThanOrEqual(box.x0);
      expect(bar.y).toBeGreaterThanOrEqual(box.y0);
      expect(bar.y + bar.h).toBeLessThanOrEqual(box.y1);
      expect(label.x).toBeGreaterThan(bar.x + bar.w);
      expect(label.x + textWidth(label.text)).toBeLessThanOrEqual(box.x1);
      expect(label.y - 6).toBeGreaterThanOrEqual(box.y0);
      expect(label.y + 6).toBeLessThanOrEqual(box.y1);
    }
  });

  it('wraps a margin name at 132 pt like any other, drawing the plan smaller instead of narrowing it', () => {
    const wide = widePlan();
    const plan: Plan = {
      ...wide,
      features: wide.features!.map((one) =>
        one.id === 'h2' ? { ...one, kind: 'bar', name: LONG_NAMES.bar } : one,
      ),
    };
    const fit = printFit(plan, A4);
    const bar = placeChips(plan, fit).find((chip) => chip.id === 'h2')!;

    expect(bar.where).toBe('margin');
    expect(bar.lines).toEqual(chipLines(LONG_NAMES.bar));
    expect(bar.lines).toHaveLength(2);
    expect(fit.s).toBeLessThan(floorFit(plan.room!, A4).s);
    expect(bar.x + bar.w / 2).toBeLessThanOrEqual(A4[0] - PRINTABLE);
  });

  it('leaves the fit of a plan whose names all fit as sc-5032 drew it', () => {
    for (const make of [samplePlan, printedRoom, densePlan]) {
      const plan = make();

      expect(printFit(plan, A4)).toEqual(floorFit(plan.room!, A4));
    }
  });

  it('sits a name on its feature where it fits, and beside it where it doesn’t', () => {
    const where = Object.fromEntries(chipsOn(printedRoom()).map((chip) => [chip.id, chip.where]));

    expect(where).toEqual({
      f1: 'on',
      f2: 'on',
      f3: 'on',
      f4: 'beside',
      f5: 'beside',
      f6: 'beside',
      f7: 'beside',
    });
  });

  it('counts a name as beside its feature only within 44 pt and with no name between it and the feature’s uncovered part', () => {
    for (const [name, make] of Object.entries(PLANS))
      for (const size of [A4, LETTER]) {
        const plan = make();
        const fit = printFit(plan, size);
        const chips = placeChips(plan, fit);
        const names = labelsOf(plan, fit).map((label) => label.box);

        for (const [index, chip] of chips.entries()) {
          if (chip.where !== 'beside') continue;
          const own = featureBox(
            plan.features!.find((one) => one.id === chip.id)!,
            fit,
          );
          const words = [...names, ...chips.slice(0, index).map(chipBox)];

          expect(apart(chipBox(chip), own), `${name} ${chip.id}`).toBeLessThanOrEqual(
            BESIDE_MOST + 0.01,
          );
          expect(seenFrom(chipBox(chip), own, words), `${name} ${chip.id}`).toBe(true);
        }
      }
  });

  describe('the strip runs to the part of the feature no name covers', () => {
    const pillar = { x0: 100, y0: 100, x1: 120, y1: 120 };
    const below = { x0: 92, y0: 124, x1: 128, y1: 140 };

    it('keeps a chip beside when a name clips the corner away from it', () => {
      expect(besideClear(below, pillar, [{ x0: 60, y0: 80, x1: 106, y1: 106 }])).toBe(true);
    });

    it('keeps a chip beside when a name over another part dips into the band', () => {
      expect(besideClear(below, pillar, [{ x0: 60, y0: 90, x1: 106, y1: 130 }])).toBe(true);
    });

    it('refuses a chip whose only way to the hatching passes a name over the near edge', () => {
      expect(besideClear(below, pillar, [{ x0: 60, y0: 112, x1: 160, y1: 122 }])).toBe(false);
    });

    it('refuses a chip with a name across the box’s near side, between it and the hatching', () => {
      expect(besideClear(below, pillar, [{ x0: 90, y0: 110, x1: 130, y1: 120 }])).toBe(false);
    });

    it('counts a part under 1 pt across as covered, so a 0.3 pt hairline leaves the pillar covered whole', () => {
      const hairline = { x0: 90, y0: 90, x1: 130, y1: 119.7 };

      expect(uncovered(pillar, [hairline])).toEqual([]);
      expect(besideClear(below, pillar, [hairline])).toBe(false);
    });

    it('keeps a chip beside a 1 pt band of the pillar no name covers', () => {
      const band = { x0: 90, y0: 90, x1: 130, y1: 119 };

      expect(uncovered(pillar, [band])).toEqual([{ x0: 100, y0: 119, x1: 120, y1: 120 }]);
      expect(besideClear(below, pillar, [band])).toBe(true);
    });

    it('keeps the clear half of a small feature that two names split into thin pieces', () => {
      const small = { x0: 0, y0: 0, x1: 10, y1: 2.4 };
      const above = { x0: 5, y0: -10, x1: 20, y1: 0.9 };
      const count = { x0: 5, y0: 1.8, x1: 20, y1: 20 };
      const left = { x0: -15, y0: 0, x1: -5, y1: 2.4 };

      for (const names of [
        [above, count],
        [count, above],
      ]) {
        expect(uncovered(small, names).length).toBeGreaterThan(0);
        expect(seenFrom(left, small, names)).toBe(true);
        expect(besideClear(left, small, names)).toBe(true);
      }
    });

    it('has no chip beside a feature under 1 pt across', () => {
      const thin = { x0: 100, y0: 100, x1: 100.8, y1: 120 };

      expect(uncovered(thin, [])).toEqual([]);
      expect(besideClear({ x0: 104, y0: 100, x1: 130, y1: 120 }, thin, [])).toBe(false);
    });

    it('has no chip beside a feature that names cover whole', () => {
      expect(uncovered(pillar, [{ x0: 90, y0: 90, x1: 130, y1: 130 }])).toEqual([]);
      expect(besideClear(below, pillar, [{ x0: 90, y0: 90, x1: 130, y1: 130 }])).toBe(false);
    });
  });

  it('sends a pillar to the margin when a name covers its edge and the only clear spot is beyond that name', () => {
    const plan = edgePillar();
    const fit = printFit(plan, A4);
    const own = featureBox(
      plan.features!.find((one) => one.id === 'f6')!,
      fit,
    );
    const pillar = placeChips(plan, fit).find((chip) => chip.id === 'f6')!;

    expect(labelsOf(plan, fit).some((label) => crosses(label.box, own))).toBe(true);
    expect(pillar.where).toBe('margin');
    expect(pillar.fits).toBe(true);
    expect(fit).toEqual(floorFit(plan.room!, A4));
  });

  it('keeps a pillar’s name beside it when a name clips the corner away from the chip', () => {
    for (const size of [A4, LETTER]) {
      const plan = cornerPillar();
      const fit = printFit(plan, size);
      const own = featureBox(
        plan.features!.find((one) => one.id === 'f6')!,
        fit,
      );
      const pillar = placeChips(plan, fit).find((chip) => chip.id === 'f6')!;

      expect(labelsOf(plan, fit).some((label) => crosses(label.box, own))).toBe(true);
      expect(pillar.where).toBe('beside');
      expect(chipBox(pillar).y0).toBeGreaterThanOrEqual(own.y1);
    }
  });

  it('sends a small pillar to the margin when every spot within 44 pt has a name between', () => {
    const plan = hemmedPillar();
    const fit = printFit(plan, A4);
    const pillar = placeChips(plan, fit).find((chip) => chip.id === 'f6')!;

    expect(pillar.where).toBe('margin');
    expect(pillar.fits).toBe(true);
    expect(pillar.leader).not.toBeNull();
    expect(fit).toEqual(floorFit(plan.room!, A4));
  });

  it('keeps a hemmed pillar’s margin name level with it, its line running under Table 10’s name, as the build does', () => {
    for (const plan of [hemmedPillar(), edgePillar()]) {
      const fit = printFit(plan, A4);
      const pillar = placeChips(plan, fit).find((chip) => chip.id === 'f6')!;
      const own = featureBox(
        plan.features!.find((one) => one.id === 'f6')!,
        fit,
      );
      const table10 = labelsOf(plan, fit).find((label) => label.id === 't10')!.box;
      const under = pillar.leader!.filter(([, y]) => y > table10.y1);

      expect(pillar.y).toBeCloseTo((own.y0 + own.y1) / 2, 6);
      expect(pillar.leader!).toHaveLength(5);
      expect(under).toHaveLength(2);
      expect(Math.min(...under.map(([x]) => x))).toBeLessThan(table10.x0);
      expect(Math.max(...under.map(([x]) => x))).toBeGreaterThan(table10.x1);
    }
  });

  it('puts an Exit’s name on the room’s side of its wall', () => {
    const plan = printedRoom();
    const fit = printFit(plan, A4);
    const [left, right] = placeChips(plan, fit).filter((chip) => chip.kind === 'exit');

    expect(left!.x - left!.w / 2).toBeGreaterThan(fit.ox);
    expect(right!.x + right!.w / 2).toBeLessThan(fit.ox + plan.room!.w * fit.s);
  });

  it('slides a name along its feature to the nearest spot clear of a table’s name', () => {
    const plan = crowded();
    const fit = printFit(plan, A4);
    const bar = placeChips(plan, fit).find((chip) => chip.id === 'f3')!;
    const middle = fit.ox + 2050 * fit.s;

    expect(bar.where).toBe('on');
    expect(bar.x).toBeGreaterThan(middle);
    expect(Math.abs(bar.y - (fit.oy + 1200 * fit.s))).toBeLessThan(0.01);
  });

  it('sets a turned oval’s name upright above it, as on it the name would cover the Interpreter’s (sc-126590)', () => {
    const plan = turnedOval();
    const fit = printFit(plan, A4);
    const chip = placeChips(plan, fit).find((one) => one.id === 'f7')!;
    const interpreter = labelsOf(plan, fit)[plan.items.findIndex((item) => item.id === 'interp')]!;

    expect(plan.features?.find((one) => one.id === 'f7')).toMatchObject({
      shape: 'oval',
      rot: 45,
    });
    expect(chip.where).toBe('beside');
    expect(chip.lines).toEqual(['Cake table']);
    expect(chip.y).toBeLessThan(fit.oy + 320 * fit.s);
    expect(hits(chipBox(chip), { round: false, ...interpreter.box })).toBe(false);
  });

  it('measures a name in the build’s Instrument Sans SemiBold and sets a single seat’s name where the build does', () => {
    const plan = turnedOval();
    const fit = printFit(plan, A4);
    const chip = placeChips(plan, fit).find((one) => one.id === 'f7')!;
    const at = plan.items.findIndex((item) => item.id === 'interp');
    const seat = plan.items[at]!;
    const name = labelsOf(plan, fit)[at]!;

    expect(chip.w).toBeCloseTo(68.5, 1);
    expect(name.x).toBeCloseTo(fit.ox + (seat.x + 28) * fit.s, 6);
    expect(name.y).toBeCloseTo(fit.oy + (seat.y - 14) * fit.s + 6.9, 6);
  });

  it('prints a long name exactly as typed, wrapped at its spaces and never cut', () => {
    const chips = chipsOn(longNames());
    const byId = Object.fromEntries(chips.map((chip) => [chip.id, chip.lines]));

    expect(byId.f7!.join(' ')).toBe(LONG_NAMES.area);
    expect(byId.f3!.join(' ')).toBe(LONG_NAMES.bar);
    expect(byId.f2!.join(' ')).toBe(LONG_NAMES.danceFloor);
    expect(byId.f7!.length).toBeGreaterThan(1);
    for (const lines of Object.values(byId))
      for (const line of lines) expect(textWidth(line)).toBeLessThanOrEqual(CHIP_MOST);
  });

  it('draws a wheelchair space empty or taken from its seat', () => {
    const plan = withSpaces();
    const spaces = spacesOf(plan, floorFit(plan.room!, A4), CHAIR_R);

    expect(spaces.map(({ id, taken }) => ({ id, taken }))).toEqual([
      { id: 't5-10', taken: true },
      { id: 't10-1', taken: false },
    ]);
  });

  it('adds nothing to a room with no features and no wheelchair spaces', () => {
    const plan = samplePlan();

    expect(hasMarks(plan)).toBe(false);
    expect(chipsOn(plan)).toEqual([]);
    expect(spacesOf(plan, floorFit(plan.room!, A4), CHAIR_R)).toEqual([]);
  });

  it('places 20 names among 120 tables, the last of them in the margin with a line', () => {
    const plan = densePlan();
    const started = performance.now();
    const chips = chipsOn(plan);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(plan.items.filter(isTable)).toHaveLength(120);
    expect(chips).toHaveLength(20);
    for (const chip of chips.filter((one) => one.where === 'margin'))
      expect(chip.leader).not.toBeNull();
  });

  it('sends a keyed name whose margin line is blocked to a band, though nothing overruns', () => {
    const cake = {
      id: 'k1',
      kind: 'area' as const,
      name: 'Cake table',
      shape: 'rect' as const,
      x: 600,
      y: 300,
      w: 120,
      l: 60,
      rot: 0,
    };
    const plan: Plan = {
      room: { name: 'Hall', w: 2000, l: 600 },
      items: [],
      sections: [],
      features: [cake],
    };
    const marks = (fit: Fit): Box[] => {
      const own = featureBox(cake, fit);
      const walls = wallsOf(plan.room!, fit);
      const mid = (own.x0 + own.x1) / 2;

      return [
        { x0: walls.x0 + 2, y0: fit.oy - 2, x1: own.x0 - 4, y1: fit.h },
        { x0: own.x1 + 4, y0: own.y0 - 12, x1: own.x1 + 12, y1: own.y1 + 12 },
        { x0: own.x0 - 12, y0: own.y1 + 4, x1: own.x1 + 12, y1: own.y1 + 12 },
        { x0: own.x0 - 12, y0: own.y0 - 12, x1: mid - 3, y1: own.y0 - 4 },
        { x0: mid + 3, y0: own.y0 - 12, x1: own.x1 + 12, y1: own.y0 - 4 },
      ];
    };
    const start: Fit = { ...floorFit(plan.room!, A4), s: 0.3, ox: 120, mid: 420 };
    const [stuck] = placeChips(plan, start, marks(start));

    expect(stuck).toMatchObject({ where: 'margin', fits: false });
    expect(overrun([stuck!], start)).toBe(0);

    const { fit, chips } = printLayout(plan, A4, start, marks);
    const [chip] = chips;

    expect(fit.s).toBe(start.s);
    expect(chip).toMatchObject({ where: 'band', fits: true });
    for (const line of segmentsOf(chip!.leader))
      for (const box of marks(fit)) expect(cuts(line, box)).toBe(false);
  });
});

describe('a feature’s name never hides a wheelchair space (sc-126585)', () => {
  const pillarOf = (plan: Plan, size: readonly [number, number]) =>
    placeChips(plan, printFit(plan, size)).find((chip) => chip.id === 'f6')!;
  const spaceBoxes = (plan: Plan, size: readonly [number, number]) =>
    spacesOf(plan, printFit(plan, size), CHAIR_R).map(({ x, y, r }) =>
      grown({ x0: x, y0: y, x1: x, y1: y }, r),
    );

  it('covers no wheelchair space, empty or taken, on A4 or Letter', () => {
    for (const [name, make] of Object.entries(PLANS))
      for (const size of [A4, LETTER]) {
        const plan = make();
        const spaces = spaceBoxes(plan, size);

        for (const chip of chipsOn(plan, size))
          for (const space of spaces)
            expect(crosses(chipBox(chip), space), `${name} ${chip.id}`).toBe(false);
      }
  });

  it('moves a pillar’s name off Table 7’s wheelchair space to the next spot beside it', () => {
    for (const taken of [false, true])
      for (const size of [A4, LETTER]) {
        const plan = spacePillar(undefined, taken);
        const [space] = spaceBoxes(plan, size).filter((_, index) => index === 1);
        const before = pillarOf(plainPillar(), size);
        const after = pillarOf(plan, size);
        const pillar = featureBox(
          plan.features!.find((one) => one.id === 'f6')!,
          printFit(plan, size),
        );

        expect(spacesOf(plan, printFit(plan, size), CHAIR_R)[1]).toMatchObject({
          id: 't7-9',
          taken,
        });
        expect(crosses(chipBox(before), space!)).toBe(true);
        expect(after.where).toBe('beside');
        expect(crosses(chipBox(after), space!)).toBe(false);
        expect(after.y).toBeCloseTo((pillar.y0 + pillar.y1) / 2, 5);
        expect(after.x + after.w / 2).toBeLessThan(pillar.x0);
        expect(apart(chipBox(after), pillar)).toBeLessThanOrEqual(BESIDE_MOST);
      }
  });

  it('keeps the same pillar’s name where it prints when the chair is not a wheelchair space', () => {
    for (const size of [A4, LETTER]) {
      const plan = plainPillar();
      const chip = pillarOf(plan, size);
      const fit = printFit(plan, size);
      const pillar = featureBox(
        plan.features!.find((one) => one.id === 'f6')!,
        fit,
      );

      expect(chip.where).toBe('beside');
      expect(chip.y).toBeCloseTo((pillar.y0 + pillar.y1) / 2, 5);
      expect(chip.x - chip.w / 2).toBeGreaterThan(pillar.x1);
    }
  });

  it('sends a pillar to the margin when every spot within 44 pt covers a wheelchair space or a name', () => {
    for (const size of [A4, LETTER]) {
      const chip = pillarOf(boxedPillar(), size);

      expect(chip.where).toBe('margin');
      expect(chip.fits).toBe(true);
      expect(chip.leader).not.toBeNull();
    }
  });

  it('draws these rooms without sections, as the build prints them unkeyed', () => {
    for (const plan of [
      spacePillar(),
      spacePillar(undefined, true),
      plainPillar(),
      boxedPillar(),
    ]) {
      expect(plan.sections).toEqual([]);
      expect(plan.items.every((item) => item.sec == null)).toBe(true);
    }
  });

  it('keeps the boxed pillar beside when its chair is not a wheelchair space', () => {
    const boxed = boxedPillar();
    const plain: Plan = {
      ...boxed,
      items: boxed.items.map((item) =>
        item.id === 't5'
          ? {
              ...item,
              chairs: item.chairs.map((one, i) => (i === 7 ? { ...one, space: false } : one)),
            }
          : item,
      ),
    };

    for (const size of [A4, LETTER]) expect(pillarOf(plain, size).where).toBe('beside');
  });
});

describe('sc-5032’s floor sheet prints named in the demo and the build (pm #133593)', () => {
  const SLACK = 3;

  function buildTouches(plan: Plan, size: readonly [number, number]): boolean {
    const fit = printLayout(plan, size).fit;
    const solids = furnitureOf(plan, fit);

    return labelsOf(plan, fit).some((label, at) => {
      if (plan.items[at]!.kind === 'single' || plan.items[at]!.kind === 'row') return false;
      const top = label.box.y0;
      const ink = {
        x0: label.box.x0 - 3,
        x1: label.box.x1 + 3,
        y0: top + SLACK,
        y1: top + (label.section ? 2 : 1) * SECTION_PITCH - SLACK,
      };

      return solids.some((solid, other) => other !== at && hits(ink, solid));
    });
  }

  it('keeps every name clear of the next row at the build’s spacing, which the sample room does not', () => {
    for (const size of [A4, LETTER]) {
      expect(buildTouches(samplePlan(), size)).toBe(true);
      expect(buildTouches(spacedRoom(), size)).toBe(false);
      expect(sheetLayout(spacedRoom(), size).key).toBeNull();
    }
  });

  it('keeps every named features sheet named in the build too', () => {
    for (const [name, make] of Object.entries(PLANS))
      for (const size of [A4, LETTER])
        if (sheetLayout(make(), size).key === null)
          expect(`${name} ${size.join('x')} ${buildTouches(make(), size)}`).toBe(
            `${name} ${size.join('x')} false`,
          );
  });
});
