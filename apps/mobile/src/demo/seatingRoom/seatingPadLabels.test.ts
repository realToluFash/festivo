import { type FloorItem, floorItems } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { withOne } from '../../kit/seatingArrange.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { clearGrabs, grabsOf, labelBox, tableWords } from './seatingPadLabels.ts';
import { placeAt } from './seatingRoomRules.ts';
import { chairsOf, rowOf } from './seatingRoomRows.ts';
import { ROW, TOP, WEDDING, WITH_ROW_AND_SEAT, table } from './seatingRoomSample.ts';
import { type Language, speechIn } from './seatingRoomWords.ts';

const [FITTED_UPRIGHT, FITTED_ON_ITS_SIDE, HALF] = [0.31, 0.34, 0.25];

/** Instrument Sans Medium's own widths, in thousandths of its size. */
const LETTERS: Record<string, number> = {
  ...{ 0: 671, 1: 389, 2: 551, 3: 577, 4: 607, 5: 578, 6: 607, 7: 546, 8: 590, 9: 615 },
  ...{ ' ': 197, o: 591, f: 362, d: 613, e: 567, s: 483, u: 596, r: 383 },
};
const wideAs = (count: string) =>
  [...count].reduce((sum, letter) => sum + (LETTERS[letter] ?? NaN), 0) * 0.012;

function countOf(id: string, language: Language) {
  const row = rowOf(WEDDING, id)!;

  return speechIn(language).t('seating.listCount', { taken: row.taken, seats: chairsOf(row) });
}

function drawnAt(s: number, language: Language = 'en', scale = 1) {
  return Array.from({ length: 10 }, (_, i) => i + 1).filter((n) => {
    const item = placeAt(WEDDING, table(n));
    if (item?.kind !== 'table') throw new Error(`Table ${n} is not a table`);
    const count = wideAs(countOf(table(n), language));

    return tableWords(item, `Table ${n}`, { s, scale, count }).both;
  });
}

describe('the count on a round table', () => {
  it('is measured as it is written, so a full table can lose it while another keeps it', () => {
    expect(countOf(table(1), 'en')).toBe('10 of 10');
    expect(drawnAt(FITTED_UPRIGHT)).toEqual([3, 5, 6, 7, 8, 9, 10]);
  });

  it('shows on every table with the room for it, and on none at half size', () => {
    expect(drawnAt(FITTED_ON_ITS_SIDE)).toHaveLength(10);
    expect(drawnAt(HALF)).toEqual([]);
  });

  it('goes by the words of the language', () => {
    expect(countOf(table(5), 'fr')).toBe('8 sur 10');
    expect(drawnAt(FITTED_UPRIGHT, 'fr')).toEqual([]);
    expect(drawnAt(FITTED_ON_ITS_SIDE, 'fr')).not.toContain(1);
  });

  it('goes by the text size', () => {
    expect(drawnAt(0.44)).toHaveLength(10);
    expect(drawnAt(0.44, 'en', 1.6)).not.toContain(1);
  });

  it('waits until it has been measured', () => {
    const item = placeAt(WEDDING, table(5)) as Extract<FloorItem, { kind: 'table' }>;

    expect(tableWords(item, 'Table 5', { s: 1, scale: 1, count: null }).both).toBe(false);
  });
});

describe('the count on a straight-sided table', () => {
  const topAt = (s: number, change: { rotation?: number; widthCm?: number } = {}) => {
    const item = withOne(placeAt(WEDDING, TOP)!, change);
    if (item.kind !== 'table') throw new Error('The top table is not a table');

    return tableWords(item, 'Top table', { s, scale: 1, count: wideAs(countOf(TOP, 'en')) });
  };

  it('keeps the same 4 points, so the top table shows its name alone at half size and fitted', () => {
    expect(countOf(TOP, 'en')).toBe('6 of 8');
    for (const s of [HALF, FITTED_UPRIGHT, FITTED_ON_ITS_SIDE])
      expect(topAt(s)).toMatchObject({ words: 'Top table', both: false });
  });

  it('comes back once the table is 34 points deep', () => {
    expect(topAt(0.377).both).toBe(false);
    expect(topAt(0.378).both).toBe(true);
  });

  it('goes by the room its words have as they stay level while it turns', () => {
    expect(topAt(0.5, { rotation: 180 }).both).toBe(true);
    expect(topAt(0.38, { rotation: 45 }).both).toBe(false);
    expect(topAt(0.8, { rotation: 45 }).both).toBe(true);
  });

  it('stands clear of the rounded corners too', () => {
    const wide = wideAs(countOf(TOP, 'en'));

    expect(topAt(0.378, { widthCm: (wide + 10.1) / 0.378 }).both).toBe(false);
    expect(topAt(0.378, { widthCm: (wide + 16) / 0.378 }).both).toBe(true);
  });
});

describe('the handles of a chosen table', () => {
  const written = (plan: typeof WEDDING, s: number) =>
    floorItems(plan).map((item) => {
      const row = rowOf(plan, item.one.id)!;
      const name = placeName(speechIn('en').t, row);

      return { item, box: labelBox(item, name, { s, scale: 1, count: 40 }) };
    });
  const handlesAt = (id: string, s: number, plan = WEDDING) => {
    const item = placeAt(plan, id)!;
    const grabs = grabsOf(item, s, { corners: true, turns: true });

    return clearGrabs(item, s, grabs, written(plan, s)).map(({ does }) => does);
  };

  it('all stand clear of the neighbours in the sample room', () => {
    for (const s of [HALF, FITTED_UPRIGHT, FITTED_ON_ITS_SIDE])
      for (const id of [TOP, table(2), table(8)])
        expect(handlesAt(id, s)).toEqual([0, 1, 2, 3, 'turn']);
  });

  it('leaves out only the one that would cover what is written for a neighbour', () => {
    const { xCm, yCm } = placeAt(WEDDING, table(2))!.one;
    const close = {
      ...WEDDING,
      tables: WEDDING.tables.map((one) =>
        one.id === table(8) ? { ...one, xCm: xCm + 170, yCm: yCm + 170 } : one,
      ),
    };

    expect(handlesAt(table(2), HALF, close)).toEqual([0, 1, 3, 'turn']);
  });

  it('counts the name a row is written with', () => {
    const row = placeAt(WITH_ROW_AND_SEAT, ROW)!;
    const box = labelBox(row, 'Row A', { s: HALF, scale: 1, count: null })!;
    const near = withOne(placeAt(WEDDING, table(2))!, {
      xCm: row.one.xCm + box.left / HALF - 190,
      yCm: row.one.yCm + box.top / HALF - 190,
    });
    const grabs = grabsOf(near, HALF, { corners: true, turns: false });

    expect(clearGrabs(near, HALF, grabs, [{ item: row, box }]).map(({ does }) => does)).toEqual([
      0, 1, 3,
    ]);
  });
});
