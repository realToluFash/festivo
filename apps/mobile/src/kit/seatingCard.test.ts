import { describe, expect, it } from 'vitest';

import { type CardItem, cardNames, clearStack, stackPlaces } from './seatingCard.ts';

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

describe('a stack of pills (sc-140932)', () => {
  it('takes the first place where no pill covers a word', () => {
    const words = [{ x: 0, y: 0, w: 40, h: 16 }];
    const one = [
      { x: 10, y: 0 },
      { x: 100, y: 0 },
    ];

    expect(clearStack([one], 30, 22, words)).toBe(1);
  });

  it('takes the place covering least when every one covers some', () => {
    const words = [{ x: 0, y: 0, w: 200, h: 16 }];
    const one = [
      { x: 0, y: 0 },
      { x: 0, y: 10 },
    ];

    expect(clearStack([one], 30, 22, words)).toBe(1);
  });

  it('sets each outer pill a pill higher than the one inside it, so none covers another', () => {
    const inner = [{ x: 10, y: 100 }];
    const outer = [{ x: 6, y: 96 }];
    const third = [{ x: 2, y: 92 }];

    expect(stackPlaces([inner, outer, third], 0, 22)).toEqual([
      { x: 10, y: 100 },
      { x: 6, y: 76 },
      { x: 2, y: 52 },
    ]);
  });

  it('moves the whole stack off a word an outer pill would cover', () => {
    const inner = [
      { x: 10, y: 100 },
      { x: 300, y: 100 },
    ];
    const outer = [
      { x: 6, y: 96 },
      { x: 304, y: 96 },
    ];

    expect(clearStack([inner, outer], 30, 22, [{ x: 0, y: 70, w: 50, h: 16 }])).toBe(1);
  });

  it('grows down from a bottom place, a pill lower than the one inside it (#144101)', () => {
    const at = (x: number, y: number) => [
      { x, y: y - 40 },
      { x: x + 40, y: y - 40 },
      { x, y },
      { x: x + 40, y },
    ];

    expect(stackPlaces([at(10, 100), at(6, 104), at(2, 108)], 2, 22)).toEqual([
      { x: 10, y: 100 },
      { x: 6, y: 124 },
      { x: 2, y: 148 },
    ]);
  });

  it('passes over a place that would cut a pill at the canvas’s edge, as it does one covering a word (#144101)', () => {
    const at = (x: number, y: number) => [
      { x, y: y - 40 },
      { x: x + 40, y: y - 40 },
      { x, y },
      { x: x + 40, y },
    ];
    const stack = [at(10, 60), at(6, 64), at(2, 68)];
    const canvas = { x: 0, y: 0, w: 800, h: 600 };

    expect(clearStack(stack, 30, 22, [])).toBe(0);
    expect(clearStack(stack, 30, 22, [], canvas)).toBe(2);
    expect(clearStack(stack, 30, 22, [{ x: 0, y: 0, w: 800, h: 72 }], canvas)).toBe(2);
  });
});

describe('a stack measured off the canvas by its edges (sc-152731)', () => {
  const canvas = { x: -0.3, y: 0.3, w: 400.1, h: 300.3 };
  const off = { x: 12.3, y: -40 };
  const clean = { x: 33.3, y: 100.1 };

  it('takes bottom left when it is wholly on the canvas at a fractional pan', () => {
    const one = [off, off, { x: 12.3, y: 100.1 }, clean, clean, clean];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(2);
  });

  it('counts a pill whose edge lies on the canvas’s edge as on it', () => {
    const one = [off, off, { x: 12.3, y: 0.3 }, clean, clean, clean];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(2);
  });

  it('still counts the part of a pill past the canvas’s edge', () => {
    const one = [
      { x: -10.3, y: 100.1 },
      { x: -4.3, y: 100.1 },
    ];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(1);
  });
});
