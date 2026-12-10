import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import type { ListRow } from './seatingList.ts';
import { colleagueReach } from './seatingRing.ts';
import { lettersBox, nameAt, roomWords, wordsApart, wordsAt } from './seatingRoomWords.ts';

const table = (one: Partial<SeatingTable>): FloorItem => ({
  kind: 'table',
  one: {
    id: 't1',
    name: 'Table 1',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 400,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
    ...one,
  },
});

describe('a table name from 50%', () => {
  it('sits on the table when it fits there', () => {
    expect(nameAt(table({}), 'Table 1', 300, 0.5, 900)).toBe(300);
  });

  it('goes below the table, past its chairs, when it does not fit on it', () => {
    const below = nameAt(table({ widthCm: 60, lengthCm: 60 }), 'Table 1', 300, 0.5, 900);

    expect(below).toBeGreaterThan(300 + 30 * 0.5);
  });

  it('goes above the table when below would cross the bottom wall', () => {
    expect(nameAt(table({ widthCm: 60, lengthCm: 60 }), 'Table 1', 300, 0.5, 320)).toBeLessThan(
      300,
    );
  });
});

describe('a zoomed-out table words', () => {
  it('sit below the table, and above it near the bottom wall', () => {
    expect(wordsAt(table({}), 200, 0.2, 900)).toBeGreaterThan(200);
    expect(wordsAt(table({}), 200, 0.2, 230)).toBeLessThan(200);
  });

  it('keep clear of a colleague ring about the table', () => {
    expect(wordsAt(table({}), 200, 0.2, 900, 60)).toBe(200 + 60 + 12);
  });
});

describe('words apart', () => {
  it('holds when no two words meet', () => {
    expect(wordsApart([lettersBox(100, 100, 'Table 1'), lettersBox(100, 125, '8 of 10')], [])).toBe(
      true,
    );
  });

  it('fails when two words meet', () => {
    expect(wordsApart([lettersBox(100, 100, 'Table 1'), lettersBox(110, 104, 'Table 2')], [])).toBe(
      false,
    );
  });

  it('fails when a colleague ring runs through a word, not when the word sits inside it', () => {
    const ring = { x: 50, y: 50, w: 200, h: 200, round: false };

    expect(wordsApart([lettersBox(50, 100, 'Table 1')], [ring])).toBe(false);
    expect(wordsApart([lettersBox(150, 150, 'Table 1')], [ring])).toBe(true);
  });
});

const t = ((key: string, values?: { taken: number; seats: number }) =>
  values == null ? key : `${values.taken} of ${values.seats}`) as unknown as TFunction;
const room = { widthCm: 2000, lengthCm: 1200 };
const noRing = () => null;

const tableRow = (id: string, xCm: number, yCm: number): ListRow => ({
  item: table({ id, name: `Table ${id}`, xCm, yCm }),
  id,
  seats: 10,
  taken: 4,
  free: 6,
  seated: [],
});

const keysOf = (rows: readonly ListRow[], s: number) =>
  roomWords(t, room, rows, { s, ox: 0, oy: 0 }, [], noRing);

describe('the room words below 50%', () => {
  it('give every table its name, its count and a fill bar when none meet', () => {
    const { labels, bars } = keysOf([tableRow('a', 300, 300), tableRow('b', 1500, 300)], 0.2);

    expect(labels.map((one) => one.key)).toEqual(['a.name', 'a.of', 'b.name', 'b.of']);
    expect(bars.map((bar) => [bar.key, bar.share])).toEqual([
      ['a.bar', 0.4],
      ['b.bar', 0.4],
    ]);
  });

  it('fall back to the names alone, no count and no bar, when two tables words meet', () => {
    const { labels, bars } = keysOf([tableRow('a', 300, 300), tableRow('b', 420, 300)], 0.2);

    expect(labels.map((one) => one.key)).toEqual(['a.name', 'b.name']);
    expect(bars).toEqual([]);
  });
});

describe('the room words from 50%', () => {
  it('name a table and a single seat, the seat to its right, and leave a row unnamed', () => {
    const row: ListRow = {
      item: {
        kind: 'row',
        one: {
          id: 'r',
          label: 'C',
          sectionId: null,
          seats: 6,
          spacingCm: 55,
          rotation: 0,
          xCm: 1000,
          yCm: 900,
          unusableSeats: [],
          version: 1,
          changedBy: null,
          seated: [],
        },
      },
      id: 'r',
      seats: 6,
      taken: 0,
      free: 6,
      seated: [],
    };
    const seat: ListRow = {
      item: {
        kind: 'seat',
        one: {
          id: 's',
          name: 'Usher',
          sectionId: null,
          xCm: 1600,
          yCm: 900,
          unusable: false,
          version: 1,
          changedBy: null,
          seated: [],
        },
      },
      id: 's',
      seats: 1,
      taken: 0,
      free: 1,
      seated: [],
    };
    const { labels, bars } = keysOf([tableRow('a', 300, 300), row, seat], 0.5);

    expect(labels.map((one) => one.key)).toEqual(['a.name', 's.name']);
    expect(labels[1]).toMatchObject({ start: true });
    expect(labels[1]?.x).toBeGreaterThan(1600 * 0.5);
    expect(bars).toEqual([]);
  });
});

describe('the room words at 52%, about a colleague’s ring (#139839)', () => {
  const s = 0.26;
  const v = { s, ox: 0, oy: 0 };
  const tables = [tableRow('3', 600, 300), tableRow('1', 600, 640), tableRow('2', 600, 980)];
  const said = (ringed: string, deep = 1) =>
    roomWords(t, room, tables, v, [], (item) =>
      item.one.id === ringed ? colleagueReach(item, v, false, deep) : null,
    ).labels;

  it('put a ringed table’s name below its ring, its letters past the ring', () => {
    const name = said('1').find((one) => one.key === '1.name');
    const ring = colleagueReach(tables[1]!.item, v, false);

    expect(name).toBeDefined();
    expect(lettersBox(name!.x, name!.y, name!.words).y).toBeGreaterThan(ring.y + ring.h);
    expect(name?.plate).toBeUndefined();
  });

  it('put a table’s name below the outermost of five colleagues’ rings (sc-140932)', () => {
    const name = said('1', 5).find((one) => one.key === '1.name');
    const outer = colleagueReach(tables[1]!.item, v, false, 5);
    const inner = colleagueReach(tables[1]!.item, v, false, 1);

    expect(outer.y + outer.h - (inner.y + inner.h)).toBeCloseTo(20);
    expect(lettersBox(name!.x, name!.y, name!.words).y).toBeGreaterThan(outer.y + outer.h);
  });

  it('draw on white the neighbour’s name a ring runs through, and only that one', () => {
    const labels = said('1');

    expect(labels.filter((one) => one.plate === true).map((one) => one.key)).toEqual(['3.name']);
  });

  it('draw no name on white when no colleague has chosen anything', () => {
    const { labels } = roomWords(t, room, tables, v, [], noRing);

    expect(labels.some((one) => one.plate === true)).toBe(false);
  });

  it('have the Floor plan draw a plated name on white', () => {
    const surface = readFileSync(
      join(__dirname, '../components/seating/SeatingRoomSurface.tsx'),
      'utf8',
    );

    expect(surface).toContain('const { labels, bars } = roomWords(');
    expect(surface).toContain('one.plate === true && styles.plate,');
    expect(surface).toMatch(/plate: \{ backgroundColor: tokens\.colorCard\b/);
  });
});
