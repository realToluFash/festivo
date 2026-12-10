import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import type { ListRow } from './seatingList.ts';
import { colleagueReach } from './seatingRing.ts';
import { overlapArea } from './seatingCard.ts';
import {
  BAR_HEIGHT,
  BAR_WIDTH,
  type ShapeLabel,
  drawnBodies,
  lettersBox,
  nameAt,
  roomWords,
  wordsAt,
} from './seatingRoomWords.ts';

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

const t = ((key: string, values?: { taken: number; seats: number; label: string }) =>
  key === 'seating.rowName'
    ? `Row ${values?.label}`
    : values == null
      ? key
      : `${values.taken} of ${values.seats}`) as unknown as TFunction;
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
});

const rowOf = (id: string, label: string, xCm: number, yCm: number, seats: number): ListRow => ({
  item: {
    kind: 'row',
    one: {
      id,
      label,
      sectionId: null,
      seats,
      spacingCm: 50,
      rotation: 0,
      xCm,
      yCm,
      unusableSeats: [],
      version: 1,
      changedBy: null,
      seated: [],
    },
  },
  id,
  seats,
  taken: 0,
  free: seats,
  seated: [],
});

describe('the room words below 50%, each item keeping what is clear (ux, #143278)', () => {
  const plan = { widthCm: 2400, lengthCm: 1800 };
  const dense = [
    rowOf('A', 'A', 1200, 360, 10),
    ...(
      [
        ['8', 870, 570],
        ['3', 1200, 570],
        ['6', 1530, 570],
        ['5', 870, 900],
        ['1', 1200, 900],
        ['4', 1530, 900],
        ['9', 870, 1230],
        ['2', 1200, 1230],
        ['7', 1530, 1230],
        ['10', 1200, 1560],
      ] as const
    ).map(([id, x, y]) => tableRow(id, x, y)),
  ];
  const tab: ShapeLabel = { key: 'A.tab', x: 0, y: 0, words: 'A' };
  const ownerOf = (key: string) => key.slice(0, key.lastIndexOf('.'));
  const said = (
    rows: readonly ListRow[],
    s: number,
    reach: Parameters<typeof roomWords>[5] = noRing,
    room = plan,
  ) => roomWords(t, room, rows, { s, ox: 0, oy: 0 }, [tab], reach);
  const boxesOf = (
    rows: readonly ListRow[],
    s: number,
    reach = noRing as Parameters<typeof roomWords>[5],
    room = plan,
  ) => {
    const { labels, bars } = said(rows, s, reach, room);

    return [
      ...labels
        .filter((one) => one.key !== tab.key)
        .map((one) => ({ id: ownerOf(one.key), box: lettersBox(one.x, one.y, one.words) })),
      ...bars.map((bar) => ({
        id: ownerOf(bar.key),
        box: { x: bar.x, y: bar.y, w: BAR_WIDTH, h: BAR_HEIGHT },
      })),
    ];
  };
  const apart = (
    rows: readonly ListRow[],
    s: number,
    reach = noRing as Parameters<typeof roomWords>[5],
    room = plan,
  ) => {
    const boxes = boxesOf(rows, s, reach, room);
    const bodies = rows.flatMap((row) =>
      drawnBodies(row.item, { s, ox: 0, oy: 0 }).map((box) => ({ id: row.id, box })),
    );
    const rings = rows.flatMap((row) => {
      const ring = reach(row.item);

      return ring == null ? [] : [ring];
    });

    return boxes.every(
      (a, i) =>
        a.box.x >= 0 &&
        a.box.y >= 0 &&
        a.box.x + a.box.w <= room.widthCm * s &&
        a.box.y + a.box.h <= room.lengthCm * s &&
        boxes.every((b, j) => j <= i || overlapArea(a.box, b.box) === 0) &&
        bodies.every((b) => b.id === a.id || overlapArea(a.box, b.box) === 0) &&
        rings.every((ring) => overlapArea(a.box, ring) === 0),
    );
  };

  it('in qa7’s room at the upright Fit, name every item and keep the counts and bars that are clear', () => {
    const { labels, bars } = said(dense, 0.23);

    expect(
      labels.filter((one) => one.key.endsWith('.name')).map((one) => ownerOf(one.key)),
    ).toEqual(dense.map((row) => row.id));
    expect(labels.filter((one) => one.key.endsWith('.of')).map((one) => one.key)).toEqual([
      '9.of',
      '7.of',
    ]);
    expect(bars.map((bar) => bar.key)).toEqual(['9.bar', '7.bar']);
    expect(apart(dense, 0.23)).toBe(true);
  });

  it('keep a row’s tab letter, whatever else meets', () => {
    [0.23, 0.16, 0.1].forEach((s) => expect(said(dense, s).labels[0], `at ${s}`).toEqual(tab));
  });

  it('still name most of the room at a smaller Fit, no word over another item', () => {
    [0.2, 0.16, 0.12].forEach((s) => {
      const names = said(dense, s).labels.filter((one) => one.key.endsWith('.name'));
      expect(names.length, `at ${s}`).toBeGreaterThan(dense.length / 2);
      expect(apart(dense, s), `at ${s}`).toBe(true);
    });
  });

  it('give a name with no clear place no words at all, its count and bar included', () => {
    const packed = [
      tableRow('a', 300, 300),
      tableRow('b', 470, 300),
      tableRow('c', 300, 470),
      tableRow('d', 470, 470),
    ];
    const { labels, bars } = said(packed, 0.12, noRing, { widthCm: 770, lengthCm: 770 });
    const named = labels.filter((one) => one.key.endsWith('.name')).map((one) => ownerOf(one.key));

    expect(named.length).toBeLessThan(packed.length);
    expect(
      labels
        .filter((one) => one.key.endsWith('.of'))
        .every((one) => named.includes(ownerOf(one.key))),
    ).toBe(true);
    expect(bars.every((bar) => named.includes(ownerOf(bar.key)))).toBe(true);
    expect(apart(packed, 0.12, noRing, { widthCm: 770, lengthCm: 770 })).toBe(true);
  });

  it('move a name off the wall, and draw no count under a moved name', () => {
    const room = { widthCm: 1000, lengthCm: 600 };
    const tight = [tableRow('Head', 130, 300)];
    const { labels, bars } = said(tight, 0.2, noRing, room);
    const name = labels.find((one) => one.key.endsWith('.name'));

    expect(name).toBeDefined();
    expect(name!.x).toBeGreaterThan(130 * 0.2);
    expect(labels.some((one) => one.key.endsWith('.of'))).toBe(false);
    expect(bars).toEqual([]);
    expect(apart(tight, 0.2, noRing, room)).toBe(true);
  });

  it('keep every word off a colleague’s ring', () => {
    const v = { s: 0.23, ox: 0, oy: 0 };
    const reach = (item: FloorItem) =>
      item.one.id === '3' ? colleagueReach(item, v, true, 3) : null;

    expect(said(dense, 0.23, reach).labels).not.toEqual(said(dense, 0.23).labels);
    expect(apart(dense, 0.23, reach)).toBe(true);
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
