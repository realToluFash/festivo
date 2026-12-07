import { describe, expect, it } from 'vitest';

import { type CardItem, cardNames, clearPlace } from './seatingCard.ts';

const room = { widthCm: 2000, lengthCm: 1200 };
const v = { s: 0.17, ox: 6, oy: 6 };

function round(id: string, xCm: number, yCm: number, half = 120): CardItem {
  return {
    id,
    name: id,
    yCm,
    box: { x0: xCm - half, y0: yCm - half, x1: xCm + half, y1: yCm + half },
    table: true,
  };
}

describe('cardNames', () => {
  it('puts a lone table’s name just below it', () => {
    const [name] = cardNames([round('Table 1', 1000, 400)], v, room);

    expect(name?.x).toBeCloseTo(6 + 1000 * 0.17);
    expect(name?.y).toBeCloseTo(6 + 520 * 0.17 + 1 + 8);
  });

  it('puts the name above a table whose foot meets the bottom wall', () => {
    const [name] = cardNames([round('Table 1', 1000, 1080)], v, room);

    expect(name?.y).toBeLessThan(6 + 1080 * 0.17);
  });

  it('puts every name of a row below it', () => {
    const names = cardNames(
      [round('Table 1', 400, 600), round('Table 2', 800, 610), round('Table 3', 1200, 600)],
      v,
      room,
    );
    expect(names).toHaveLength(3);
    expect(names.every((name) => name.y > 6 + 730 * 0.17)).toBe(true);
  });

  it('puts a ringed table’s name outside its colleague’s ring (sc-60716)', () => {
    const ring = { x: 6 + 860 * 0.17, y: 6 + 260 * 0.17, w: 280 * 0.17, h: 280 * 0.17 };
    const [name] = cardNames([{ ...round('Table 1', 1000, 400), ring }], v, room);

    expect((name?.y ?? 0) - 8).toBeGreaterThanOrEqual(ring.y + ring.h);
  });
});

describe('clearPlace', () => {
  it('takes the first place that covers no words', () => {
    const words = [{ x: 0, y: 0, w: 40, h: 16 }];

    expect(
      clearPlace(
        [
          { x: 10, y: 0 },
          { x: 100, y: 0 },
        ],
        30,
        22,
        words,
      ),
    ).toEqual({ x: 100, y: 0 });
  });

  it('takes the place covering least when every one covers some', () => {
    const words = [{ x: 0, y: 0, w: 200, h: 16 }];

    expect(
      clearPlace(
        [
          { x: 0, y: 0 },
          { x: 0, y: 10 },
        ],
        30,
        22,
        words,
      ),
    ).toEqual({ x: 0, y: 10 });
  });
});
