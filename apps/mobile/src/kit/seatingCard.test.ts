import { describe, expect, it } from 'vitest';

import { type CardItem, cardNames } from './seatingCard.ts';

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
});
