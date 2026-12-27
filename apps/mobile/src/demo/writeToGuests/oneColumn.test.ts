import { describe, expect, it } from 'vitest';

import { goesInColumn } from './oneColumn.ts';

describe('goesInColumn', () => {
  it('keeps the foot in place while 240 are left over it', () => {
    expect(goesInColumn(240, 900, 0)).toBe(false);
    expect(goesInColumn(239, 900, 0)).toBe(true);
  });

  it('answers the same before the foot opens and after', () => {
    expect(goesInColumn(420, 900, 180)).toBe(goesInColumn(240, 900, 0));
    expect(goesInColumn(419, 900, 180)).toBe(goesInColumn(239, 900, 0));
  });

  it('leaves the foot where it is when nothing is hidden', () => {
    expect(goesInColumn(150, 150, 180)).toBe(false);
  });
});
