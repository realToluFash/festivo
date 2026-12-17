import { describe, expect, it } from 'vitest';

import {
  crosses,
  cuts,
  featureBox,
  densePlan,
  edgePillar,
  furnitureOf,
  grown,
  hemmedPillar,
  hits,
  longNames,
  printLayout,
  printedRoom,
  rightOf,
  segmentsOf,
  spacedRoom,
  spacesOf,
  wallsOf,
} from './printFeatures.ts';
import {
  type Ref,
  KEY_FOOT,
  LEAST_PT,
  crowdedAt,
  keyChoice,
  keyedFit,
  referencesOf,
  refused,
  settled,
  sheetLayout,
  topHolds,
  unplaced,
} from './printKey.ts';
import {
  HALL,
  LONG_TABLE,
  addAll,
  banquetHall,
  crowdedHall,
  featuredHall,
  longHall,
  mixedHall,
  namedGrid,
  numberedHall,
  renamedHall,
  smallHall,
} from './printKeyPlans.ts';
import { LINE_PT, apart, partsOf, toSegment } from './printLines.ts';
import { withSpace } from './roomFeatures.ts';
import {
  CHAIR_R,
  type Item,
  type Plan,
  chairsOf,
  isTable,
  keepsClear,
  samplePlan,
  turn,
} from './seating.ts';

const A4: readonly [number, number] = [842, 595];
const LETTER: readonly [number, number] = [792, 612];
const SHEETS: readonly (readonly [string, () => Plan, readonly [number, number]])[] = [
  ['crowdedA4', crowdedHall, A4],
  ['crowdedLetter', crowdedHall, LETTER],
  ['crowdedNumbers', numberedHall, A4],
  ['crowdedRenamed', renamedHall, A4],
  ['crowdedLong', longHall, A4],
  ['crowdedFeatures', featuredHall, A4],
  ['crowdedFeaturesLetter', featuredHall, LETTER],
  ['crowdedMixed', mixedHall, A4],
];
/** Sheets with their references off their items, how many, and every line on them: the Letter plan with sc-110753's 20 features (none, once the Cake table and the Photo booth go above the plan, but the features' own lines), 40 cm tables on A4, the long name on Letter ("100", whose top is too narrow beside the wider key), and a row and two single seats. */
const LINED: readonly (readonly [string, () => Plan, readonly [number, number], number])[] = [
  ['crowdedFeaturesLetter', featuredHall, LETTER, 0],
  ['crowdedSmall', smallHall, A4, 120],
  ['crowdedLongLetter', longHall, LETTER, 1],
  ['crowdedMixed', mixedHall, A4, 3],
];

function keyed(make: () => Plan, size: readonly [number, number]) {
  const plan = make();
  const layout = sheetLayout(plan, size);

  if (layout.refs == null || layout.key == null) throw new Error('the sheet is not keyed');
  return { plan, ...layout, refs: layout.refs, key: layout.key };
}

describe('the crowded floor plan: references and a key (sc-111738)', () => {
  it('leaves the spaced sample room, whose names fit, exactly as sc-5032 and sc-110753 drew it', () => {
    for (const size of [A4, LETTER]) {
      const plan = spacedRoom();
      const plain = printLayout(plan, size);
      const layout = sheetLayout(plan, size);

      expect(crowdedAt(plan, plain.fit)).toBe(false);
      expect(layout.refs).toBeNull();
      expect(layout.key).toBeNull();
      expect(layout.fit).toEqual(plain.fit);
      expect(layout.chips).toEqual(plain.chips);
    }
  });

  it.each(SHEETS)(
    '%s puts every table’s reference on its own top, at 7 pt or more',
    (_, make, size) => {
      const { plan, fit, refs, key } = keyed(make, size);

      expect(key.fits).toBe(true);
      expect(key.px).toBeGreaterThanOrEqual(LEAST_PT);
      for (const item of plan.items.filter(isTable)) {
        const ref = refs.find((one) => one.id === item.id)!;

        expect(ref.inside, item.name).toBe(true);
        expect(ref.px).toBeGreaterThanOrEqual(LEAST_PT);
        expect(topHolds(item, fit, ref.text, ref.px), item.name).toBe(true);
      }
    },
  );

  it.each([
    ...SHEETS,
    ...LINED.filter(([name]) => SHEETS.every(([one]) => one !== name)).map(
      ([name, make, size]) => [name, make, size] as const,
    ),
  ])('%s overlaps nothing: references, furniture, feature names and the key', (_, make, size) => {
    const { plan, fit, refs, chips, key } = keyed(make, size);
    const solids = furnitureOf(plan, fit);
    const chipBoxes = chips.map((chip) => ({
      x0: chip.x - chip.w / 2,
      y0: chip.y - chip.h / 2,
      x1: chip.x + chip.w / 2,
      y1: chip.y + chip.h / 2,
    }));

    refs.forEach((ref, index) => {
      for (const other of refs.slice(index + 1)) expect(crosses(ref.box, other.box)).toBe(false);
      for (const box of chipBoxes) expect(crosses(grown(ref.box, 1), box)).toBe(false);
      if (!ref.inside) {
        expect(ref.fits, ref.text).toBe(true);
        for (const solid of solids) expect(hits(ref.box, solid), ref.text).toBe(false);
      }
    });
    chips.forEach((chip, index) => {
      for (const solid of solids) expect(hits(chipBoxes[index]!, solid), chip.id).toBe(false);
    });
    for (const chip of chips) {
      expect(chip.fits, chip.id).toBe(true);
      expect(chip.x + chip.w / 2).toBeLessThanOrEqual(rightOf(fit));
    }
    expect(fit.ox + plan.room!.w * fit.s).toBeLessThan(key.x0);
    key.rows.forEach((row, index) => {
      expect(row.box.x0).toBeGreaterThanOrEqual(key.x0 - 1e-6);
      expect(row.box.y1).toBeLessThanOrEqual(size[1] - KEY_FOOT + 1e-6);
      for (const other of key.rows.slice(index + 1))
        expect(crosses(grown(row.box, -0.01), other.box), `${row.ref} ${other.ref}`).toBe(false);
    });
    expect(key.x0 + key.w).toBeLessThanOrEqual(size[0] - 36 + 1e-6);
    expect(refused({ fit, chips, refs, key })).toBe(false);
  });

  it('refuses a keyed sheet on which a feature’s name finds no place, as one whose reference finds none, and never a sheet that is not keyed', () => {
    const { fit, chips, refs, key } = keyed(featuredHall, A4);
    const layout = { fit, chips, refs, key };
    const name = chips.findIndex((chip) => chip.where === 'band');
    const without = (index: number) =>
      chips.map((chip, at) => (at === index ? { ...chip, fits: false } : chip));

    expect(name).toBeGreaterThanOrEqual(0);
    expect(refused({ ...layout, chips: without(name) })).toBe(true);
    expect(refused({ ...layout, chips: without(chips.length - 1) })).toBe(true);
    expect(
      refused({
        ...layout,
        chips: chips.map((chip, at) => (at === name ? { ...chip, x: rightOf(fit) } : chip)),
      }),
    ).toBe(true);
    expect(refused({ ...layout, refs: refs.map((ref, at) => ({ ...ref, fits: at > 0 })) })).toBe(
      true,
    );
    expect(refused({ ...layout, key: { ...key, fits: false } })).toBe(true);
    for (const size of [A4, LETTER]) {
      const plain = sheetLayout(samplePlan(), size);

      expect(
        refused({ ...plain, chips: plain.chips.map((chip) => ({ ...chip, fits: false })) }),
      ).toBe(false);
    }
  });

  it('passes over a key size that gives every reference a line but leaves a feature’s name with no place, for a smaller one that places both', () => {
    const { plan, fit, chips, refs, key } = keyed(featuredHall, A4);
    const tables = plan.items.filter(isTable).length;
    const nameless = chips.map((chip, at) => (at === 0 ? { ...chip, fits: false } : chip));
    const at8 = {
      layout: { fit, chips: nameless, refs, key: { ...key, px: 8 } },
      misses: unplaced(refs, nameless),
      inside: tables,
    };
    const at75 = {
      layout: { fit, chips, refs, key: { ...key, px: 7.5 } },
      misses: unplaced(refs, chips),
      inside: tables,
    };

    expect(refs.every((ref) => ref.fits)).toBe(true);
    expect(at8.misses).toBe(1);
    expect(at75.misses).toBe(0);
    expect(settled(at8, tables)).toBe(false);
    expect(settled(at75, tables)).toBe(true);
    expect(keyChoice(keyChoice(null, at8), at75).layout.key?.px).toBe(7.5);
    expect(refused(keyChoice(keyChoice(null, at8), at75).layout)).toBe(false);
  });

  it(
    'refuses the plan the crowdedNamesRefused state draws, on US Letter',
    { timeout: 180000 },
    () => {
      expect(refused(sheetLayout(namedGrid(), LETTER))).toBe(true);
    },
  );

  it.each(LINED)(
    '%s joins each reference off its item to it by a line ending in a dot on that item',
    (_, make, size, count) => {
      const { plan, fit, refs } = keyed(make, size);
      const parts = partsOf(plan, fit);
      const lined = refs.filter((ref) => ref.leader != null);

      expect(lined).toHaveLength(count);
      for (const ref of refs) {
        const item = plan.items.find((one) => one.id === ref.id)!;
        const holds = isTable(item) && topHolds(item, fit, ref.text, LEAST_PT);

        expect(ref.inside, item.name).toBe(holds);
        expect(ref.leader == null, item.name).toBe(holds);
        if (holds) continue;
        const [x0, y0] = ref.leader![0]!;
        const [dx, dy] = ref.leader!.at(-1)!;
        const near = grown(ref.box, 1.01);

        expect(ref.fits, item.name).toBe(true);
        expect(x0 >= near.x0 && x0 <= near.x1 && y0 >= near.y0 && y0 <= near.y1, item.name).toBe(
          true,
        );
        expect(
          parts.some(
            (part) =>
              part.owner === item.id && Math.hypot(dx - part.x, dy - part.y) <= part.r + 1e-6,
          ),
          item.name,
        ).toBe(true);
      }
    },
  );

  it.each(LINED)(
    '%s draws no two lines crossing, sc-110753’s included, and none through a reference, a name, the key or another table or chair',
    (_, make, size) => {
      const { plan, fit, refs, chips, key } = keyed(make, size);
      const rounds = partsOf(plan, fit).filter((part) => part.round);
      const lines = [
        ...refs.flatMap((ref) => segmentsOf(ref.leader).map((line) => ({ id: ref.id, line }))),
        ...chips.flatMap((chip) => segmentsOf(chip.leader).map((line) => ({ id: chip.id, line }))),
      ];
      const chipBoxes = chips.map((chip) => ({
        x0: chip.x - chip.w / 2,
        y0: chip.y - chip.h / 2,
        x1: chip.x + chip.w / 2,
        y1: chip.y + chip.h / 2,
      }));

      lines.forEach(({ id, line }, index) => {
        for (const other of lines.slice(index + 1))
          if (other.id !== id)
            expect(apart(line, other.line), `${id} ${other.id}`).toBeGreaterThanOrEqual(1.2);
        for (const ref of refs)
          if (ref.id !== id) expect(cuts(line, ref.box), `${id} ${ref.id}`).toBe(false);
        if (refs.some((ref) => ref.id === id)) {
          for (const box of chipBoxes) expect(cuts(line, box), id).toBe(false);
          for (const part of rounds)
            if (part.owner !== id)
              expect(
                toSegment(line[0], line[1], [part.x, part.y]),
                `${id} ${part.owner}`,
              ).toBeGreaterThan(part.r + LINE_PT / 2);
        }
        expect(Math.max(line[0][0], line[1][0])).toBeLessThan(key.x0);
      });
    },
  );

  it(
    'sends a feature’s name to the band nearer it, with its line and dot, before drawing the plan smaller for it or setting it over a chair',
    { timeout: 20000 },
    () => {
      const plan = featuredHall();
      const { fit, chips, key } = keyed(featuredHall, LETTER);
      const walls = wallsOf(plan.room!, fit);
      const banded = chips.filter((chip) => chip.where === 'band');

      expect(fit.s).toBeCloseTo(keyedFit(plan, LETTER, key).s, 9);
      expect(banded.map((chip) => chip.id).sort()).toEqual(['k11', 'k12', 'k19', 'k20']);
      for (const chip of banded) {
        const own = featureBox(
          plan.features!.find((one) => one.id === chip.id)!,
          fit,
        );
        const leader = chip.leader!;
        const [dx, dy] = leader.at(-1)!;

        const exit = chip.id === 'k11' || chip.id === 'k12';

        expect(chip.lines).toEqual([
          exit ? 'Exit' : chip.id === 'k19' ? 'Cake table' : 'Photo booth',
        ]);
        if (exit) {
          expect(chip.y - chip.h / 2).toBeGreaterThan(walls.y1);
          expect(chip.y + chip.h / 2).toBeLessThanOrEqual(LETTER[1] - 12);
        } else {
          expect(chip.y + chip.h / 2).toBeLessThan(walls.y0);
          expect(chip.y - chip.h / 2).toBeGreaterThanOrEqual(12);
        }
        expect(chip.x - chip.w / 2).toBeGreaterThanOrEqual(12);
        expect(leader.length - 2).toBeLessThanOrEqual(4);
        for (const [[ax, ay], [bx, by]] of segmentsOf(leader))
          expect(ax === bx || ay === by).toBe(true);
        expect(dx >= own.x0 && dx <= own.x1 && dy >= own.y0 && dy <= own.y1, chip.id).toBe(true);
      }
    },
  );

  it('leaves sc-110753’s unkeyed sheets as it draws them, margin names included, never above or below the plan', () => {
    for (const make of [printedRoom, longNames, edgePillar, hemmedPillar, densePlan])
      for (const size of [A4, LETTER]) {
        const plan = make();
        const layout = sheetLayout(plan, size);

        expect(layout.key).toBeNull();
        expect(layout.chips.some((chip) => chip.where === 'band')).toBe(false);
      }
  });

  it('places a row longer than a 4 m cell clear of the tables near its ends, as FloorGeometry::nearestFree does', () => {
    const tables = crowdedHall()
      .items.slice(0, 2)
      .map((table, index) => ({
        ...table,
        x: HALL.w / 2 + (index === 0 ? -800 : 800),
        y: HALL.l / 2,
      }));
    const row: Item = {
      id: 'qlong',
      kind: 'row',
      name: 'Row L',
      label: 'L',
      x: 0,
      y: 0,
      spacing: 50,
      rot: 0,
      sec: null,
      chairs: Array.from({ length: 32 }, () => ({ state: 'empty' as const })),
    };
    const [placed] = addAll(HALL, [], [row], tables);

    expect(keepsClear(placed!, tables)).toBe(true);
  });

  it('lists every table, row and single seat once, with taken of seats', () => {
    const { plan, key } = keyed(mixedHall, A4);

    expect(key.rows.map((row) => row.id).sort()).toEqual(plan.items.map((item) => item.id).sort());
    expect(key.rows.find((row) => row.id === 'q1')!.count).toBe('7/10');
    expect(key.rows.find((row) => row.id === 'qrow')!.count).toBe('6/10');
    expect(key.rows.find((row) => row.id === 'qdoor')!.count).toBe('1/1');
  });

  it('wraps a long name whole, at spaces and after a hyphen, never cutting it', () => {
    for (const size of [A4, LETTER]) {
      const { key } = keyed(longHall, size);
      const lines = key.rows.find((row) => row.id === 'q7')!.lines;

      expect(lines.join('')).toBe(LONG_TABLE);
      expect(lines.length).toBeGreaterThan(1);
      for (const line of lines.slice(0, -1)) expect(line).toMatch(/[ -]$/u);
    }
  });

  it('gives "Table 1" to "Table 120" the references 1 to 120', () => {
    const refs = referencesOf(crowdedHall());

    for (let n = 1; n <= 120; n += 1) expect(refs.get(`q${n}`)).toBe(String(n));
  });

  it('lets tables named "1" to "120" carry only their own names, each name in the key', () => {
    const { plan, refs, key } = keyed(numberedHall, A4);

    for (const item of plan.items) {
      expect(refs.find((ref) => ref.id === item.id)!.text).toBe(item.name);
      expect(key.rows.find((row) => row.id === item.id)!.lines).toEqual([item.name]);
    }
    expect(key.columns.text.join(' · ')).toBe('On the plan · Name · Seated');
  });

  it('gives Table 5 renamed "12" the 12, and Table 12 the 5', () => {
    const refs = referencesOf(renamedHall());

    expect(refs.get('q5')).toBe('12');
    expect(refs.get('q12')).toBe('5');
    for (let n = 1; n <= 120; n += 1)
      if (n !== 5 && n !== 12) expect(refs.get(`q${n}`)).toBe(String(n));
  });

  it('never gives a number that is another item’s name, and gives each item its own', () => {
    const refs = referencesOf(mixedHall());

    expect(refs.get('q120')).toBe('12');
    expect(refs.get('q12')).not.toBe('12');
    expect(refs.get('qdoor')).toBe('120');
    expect(refs.get('qinterp')).toBe('121');
    expect(refs.get('q12')).toBe('122');
    expect(refs.get('qrow')).toBe('A');
    expect(new Set(refs.values()).size).toBe(refs.size);
  });

  it('groups the key by section, in the plan’s order, then the items in none', () => {
    const { key } = keyed(mixedHall, A4);

    expect(key.groups.map((group) => group.text)).toEqual(
      expect.arrayContaining(['Stage side', 'Garden side', 'No section']),
    );
    const firstOf = (text: string) => key.groups.findIndex((group) => group.text === text);

    expect(firstOf('Stage side')).toBeLessThan(firstOf('Garden side'));
    expect(firstOf('Garden side')).toBeLessThan(firstOf('No section'));
  });
});

describe('two references on one line on a one-page sheet (sc-158577)', () => {
  const sharing = (refs: readonly Ref[]) =>
    refs.flatMap((ref, at) =>
      refs
        .slice(at + 1)
        .filter((other) => ref.box.y0 < other.box.y1 && other.box.y0 < ref.box.y1)
        .map((other) => ({
          ref,
          other,
          gap: Math.max(other.box.x0 - ref.box.x1, ref.box.x0 - other.box.x1),
        })),
    );

  it.each([
    ['banquet', banquetHall, A4],
    ...SHEETS,
    ...LINED.filter(([name]) => SHEETS.every(([one]) => one !== name)).map(
      ([name, make, size]) => [name, make, size] as const,
    ),
  ] as const)(
    '%s keeps two references that share a line half the reference size apart',
    (_, make, size) => {
      for (const { ref, other, gap } of sharing(keyed(make, size).refs))
        expect(gap, `${ref.text} ${other.text}`).toBeGreaterThanOrEqual(ref.px / 2);
    },
  );

  it('keeps the banquet on one keyed page at 7 pt, each table’s reference once, on its top or lined to it', () => {
    const { plan, fit, refs } = keyed(banquetHall, A4);
    const parts = partsOf(plan, fit);

    expect(refused(sheetLayout(banquetHall(), A4))).toBe(false);
    expect(sharing(refs).length).toBeGreaterThan(0);
    expect(refs.map((ref) => ref.id).sort()).toEqual(plan.items.map((item) => item.id).sort());
    for (const ref of refs) {
      const item = plan.items.find((one) => one.id === ref.id)!;

      expect(ref.px).toBe(7);
      if (ref.inside) expect(topHolds(item, fit, ref.text, ref.px), item.name).toBe(true);
      else {
        const [dx, dy] = ref.leader!.at(-1)!;

        expect(
          parts.some(
            (part) =>
              part.owner === item.id && Math.hypot(dx - part.x, dy - part.y) <= part.r + 1e-6,
          ),
          item.name,
        ).toBe(true);
      }
    }
  });
});

describe('a keyed sheet’s feature names and the wheelchair spaces (sc-126585)', () => {
  /** The chair nearest each pillar made a wheelchair space, so each pillar's name is placed beside one. */
  function spacedHall(): Plan {
    const plan = featuredHall();
    const chairs = plan.items.filter(isTable).flatMap((item) =>
      chairsOf(item).map((at, index) => {
        const [x, y] = turn(at, item.rot);

        return { id: item.id, index, x: item.x + x, y: item.y + y };
      }),
    );

    return (plan.features ?? [])
      .filter((one) => one.kind === 'pillar')
      .reduce((spaced, pillar) => {
        const near = chairs.reduce((a, b) =>
          Math.hypot(b.x - pillar.x, b.y - pillar.y) < Math.hypot(a.x - pillar.x, a.y - pillar.y)
            ? b
            : a,
        );

        return withSpace(spaced, near.id, near.index);
      }, plan);
  }

  it('sets no feature’s name over a wheelchair space on the keyed sheet', () => {
    const plan = spacedHall();
    const layout = sheetLayout(plan, A4);
    const spaces = spacesOf(plan, layout.fit, CHAIR_R);

    expect(layout.key).not.toBeNull();
    expect(spaces).toHaveLength(6);
    for (const chip of layout.chips)
      for (const { x, y, r } of spaces)
        expect(
          crosses(
            {
              x0: chip.x - chip.w / 2,
              y0: chip.y - chip.h / 2,
              x1: chip.x + chip.w / 2,
              y1: chip.y + chip.h / 2,
            },
            grown({ x0: x, y0: y, x1: x, y1: y }, r),
          ),
          chip.id,
        ).toBe(false);
  });
});
