import { describe, expect, it } from 'vitest';

import { crosses, furnitureOf, grown, hits, printLayout, rightOf } from './printFeatures.ts';
import { KEY_FOOT, LEAST_PT, crowdedAt, referencesOf, sheetLayout, topHolds } from './printKey.ts';
import {
  LONG_TABLE,
  crowdedHall,
  featuredHall,
  longHall,
  mixedHall,
  numberedHall,
  renamedHall,
} from './printKeyPlans.ts';
import { type Plan, isTable, samplePlan } from './seating.ts';

const A4: readonly [number, number] = [842, 595];
const LETTER: readonly [number, number] = [792, 612];
const SHEETS: readonly (readonly [string, () => Plan, readonly [number, number]])[] = [
  ['crowdedA4', crowdedHall, A4],
  ['crowdedLetter', crowdedHall, LETTER],
  ['crowdedNumbers', numberedHall, A4],
  ['crowdedRenamed', renamedHall, A4],
  ['crowdedLong', longHall, A4],
  ['crowdedLongLetter', longHall, LETTER],
  ['crowdedFeatures', featuredHall, A4],
  ['crowdedMixed', mixedHall, A4],
];

function keyed(make: () => Plan, size: readonly [number, number]) {
  const plan = make();
  const layout = sheetLayout(plan, size);

  if (layout.refs == null || layout.key == null) throw new Error('the sheet is not keyed');
  return { plan, ...layout, refs: layout.refs, key: layout.key };
}

describe('the crowded floor plan: references and a key (sc-111738)', () => {
  it('leaves the sample plan, whose names fit, exactly as sc-5032 and sc-110753 drew it', () => {
    for (const size of [A4, LETTER]) {
      const plan = samplePlan();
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

  it.each(SHEETS)(
    '%s overlaps nothing: references, furniture, feature names and the key',
    (_, make, size) => {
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
    },
  );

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
    expect(key.columns.text).toBe('On the plan · Name · Seated');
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
