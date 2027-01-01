import type { RoomFeature, SeatingTable } from '@soirely/api-client';
import { boxOf, overlapping, rowExtent } from '@soirely/domain';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { type FloorItem, type Placing, footprintOf } from './seatingItems.ts';
import { coversAt, drawnAt, featureNamesAt, landingOn, newItemOf } from './seatingPlacing.ts';

const t = i18next.getFixedT('en');
const ROOM = { widthCm: 2400, lengthCm: 1800 };
const KINDS: Placing[] = [
  { kind: 'table', shape: 'round' },
  { kind: 'table', shape: 'rectangular' },
  { kind: 'table', shape: 'head' },
  { kind: 'table', shape: 'cocktail' },
  { kind: 'row' },
  { kind: 'seat' },
];
const ROUND = KINDS[0]!;
const ROW = KINDS[4]!;

function tableAt(id: string, name: string, xCm: number, yCm: number): FloorItem {
  const made = newItemOf(t, ROUND, []).one as SeatingTable;

  return { kind: 'table', one: { ...made, id, name, xCm, yCm } };
}

function stage(change: Partial<RoomFeature> = {}): RoomFeature {
  return {
    id: 'stage',
    kind: 'stage',
    name: null,
    shape: 'rectangle',
    widthCm: 600,
    lengthCm: 300,
    rotation: 0,
    xCm: 500,
    yCm: 250,
    version: 1,
    changedBy: null,
    ...change,
  };
}

function land(
  placing: Placing,
  at: [number, number],
  {
    items = [],
    features = [],
    snap = true,
    s = 0.53,
    system = 'metric',
    view = { ox: 0, oy: 0, w: 4000, h: 4000, tools: [] },
  }: {
    items?: FloorItem[];
    features?: RoomFeature[];
    snap?: boolean;
    s?: number;
    system?: 'metric' | 'us';
    view?: Parameters<typeof landingOn>[0]['view'];
  } = {},
) {
  return landingOn({
    t,
    placing,
    items,
    plan: { ...ROOM, features },
    system,
    snap,
    s,
    view,
  })(at);
}

const spot = (item: FloorItem | null) => [item?.one.xCm, item?.one.yCm];

describe('what a click on the floor adds (sc-224200)', () => {
  it('takes the next free name, as the API does', () => {
    const named = (placing: Placing, items: FloorItem[]) => {
      const { one } = newItemOf(t, placing, items);

      return 'label' in one ? one.label : one.name;
    };
    const rows = Array.from({ length: 27 }, (_, i): FloorItem => {
      const made = newItemOf(t, ROW, []);

      if (made.kind !== 'row') throw new Error('not a row');
      const letter = String.fromCharCode(65 + (i % 26));

      return { kind: 'row', one: { ...made.one, id: `r${i}`, label: i < 26 ? letter : 'AA' } };
    });

    expect(named(ROUND, [tableAt('a', 'table  1', 0, 0), tableAt('b', 'Table 3', 0, 0)])).toBe(
      'Table 2',
    );
    expect(named(ROW, [])).toBe('A');
    expect(named(ROW, rows.slice(0, 26))).toBe('AA');
    expect(named(ROW, rows)).toBe('AB');
    expect(named({ kind: 'seat' }, [tableAt('a', 'Table 1', 0, 0)])).toBe('Seat 1');
  });

  it.each(KINDS)('follows the pointer to the grid, or the centimetre without it: %o', (placing) => {
    expect(spot(land(placing, [1203.4, 897.2], { snap: false }))).toEqual([1203, 897]);
    expect(spot(land(placing, [1203.4, 897.2]))).toEqual([1200, 900]);
    expect(spot(land(placing, [1203.4, 897.2], { system: 'us' }))).toEqual([1204, 899]);
  });

  it('adds nothing past the walls, and stays inside them beside one', () => {
    expect(land(ROUND, [-1, 500])).toBeNull();
    expect(land(ROUND, [500, 1801])).toBeNull();
    const item = land(ROUND, [1, 1])!;

    expect(boxOf(item).x0).toBeGreaterThanOrEqual(-0.5);
    expect(boxOf(item).y0).toBeGreaterThanOrEqual(-0.5);
  });

  it.each([true, false])('covers no item or its name over a table, snap %s', (snap) => {
    const items = [tableAt('a', 'Table 1', 700, 700), tableAt('b', 'Table 2', 1100, 700)];

    for (const s of [0.2, 0.53, 1.5])
      for (const placing of KINDS) {
        const item = land(placing, [710, 690], { items, s, snap })!;
        const mine = drawnAt(t, s)(item);

        for (const other of items) {
          expect(overlapping(footprintOf(item), footprintOf(other))).toBe(false);
          if (s < 0.25) continue;
          const theirs = drawnAt(t, s)(other);

          for (const a of [mine.chosen, ...mine.words])
            for (const b of [theirs.body, ...theirs.words])
              expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
        }
      }
  });

  it('lands in view and clear of the tools', () => {
    const tool = { x0: 12, y0: 330, x1: 400, y1: 390 };
    const s = 0.75;
    const view = { ox: 0, oy: 0, w: 860, h: 400, tools: [tool] };
    const { body, words } = drawnAt(t, s)(land(ROW, [400, 470], { s, view })!);

    for (const box of [body, ...words]) {
      expect(box.x0 * s >= 0 && box.y0 * s >= 0 && box.x1 * s <= 860 && box.y1 * s <= 400).toBe(
        true,
      );
      expect(box.y1 * s <= tool.y0 || box.x0 * s >= tool.x1).toBe(true);
    }
  });

  it('moves a feature’s name clear of the item on it from 50%, never below', () => {
    const on = land(ROW, [500, 250], { features: [stage()] })!;
    const at = (s: number) => featureNamesAt(t, [stage()], coversAt(t, [on], s), s, ROOM);
    const [x, y] = at(0.53).get('stage')!;

    expect(spot(on)).toEqual([500, 250]);
    expect([x, y]).not.toEqual([500, 250]);
    expect(Math.abs(y - 250)).toBeLessThan(150);
    expect(Math.abs(x - 500)).toBeLessThan(300);
    expect(at(0.2).get('stage')).toEqual([500, 250]);
    expect(rowExtent({ seats: 10, spacingCm: 50 })[0]).toBeLessThan(300);
  });

  it('goes beside the name of a feature with no other spot for it', () => {
    const bar = stage({ kind: 'bar', widthCm: 80, lengthCm: 50 });

    expect(spot(land(ROW, [500, 250], { features: [bar] }))).not.toEqual([500, 250]);
  });
});
