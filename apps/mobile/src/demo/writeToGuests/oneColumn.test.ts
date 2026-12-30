import { describe, expect, it } from 'vitest';

import { goesInColumn, staysOver } from './oneColumn.ts';

describe('staysOver', () => {
  it('holds a heading while 240 are left under it, and says the same wherever it stands', () => {
    const whole = 790;
    for (const [tall, stays] of [
      [286, true],
      [550, true],
      [551, false],
      [953, false],
    ] as const)
      expect([
        staysOver(Math.max(0, whole - tall), tall, true),
        staysOver(whole, tall, false),
      ]).toEqual([stays, stays]);
  });
});

describe('goesInColumn', () => {
  it('keeps the foot in place while 240 are left over it at its tallest', () => {
    expect(goesInColumn(420, 900, 180, 0)).toBe(false);
    expect(goesInColumn(419, 900, 180, 0)).toBe(true);
  });

  it.each([180, 70, 20])('answers the same with %i of names open as with none', (names) => {
    expect(goesInColumn(420 - names, 900, 180, names)).toBe(false);
    expect(goesInColumn(419 - names, 900, 180, names)).toBe(true);
    expect(goesInColumn(410 - names, 900, 180, names)).toBe(true);
  });

  it('leaves the foot where it is when nothing is hidden', () => {
    expect(goesInColumn(150, 150, 180, 0)).toBe(false);
  });

  it('leaves it there when only the open names hide something', () => {
    expect(goesInColumn(400, 380, 180, 0)).toBe(false);
    expect(goesInColumn(220, 380, 180, 180)).toBe(false);
  });
});
