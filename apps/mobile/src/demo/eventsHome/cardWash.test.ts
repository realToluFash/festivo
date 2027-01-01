import { describe, expect, it } from 'vitest';

import { cardShade, leastOnPill } from './cardWash.ts';

const VIOLET = ['#5A3DF0', '#8A42C8'] as const;
const EMERALD = ['#0A7F5E', '#35B98A'] as const;
const AMBER = ['#C2500C', '#E89A3C'] as const;

describe('the shade of the card', () => {
  it('is the drawn one where white is read on it', () => {
    expect(cardShade(VIOLET)).toEqual([0.3, 0.44, 0.66]);
  });

  it.each([EMERALD, AMBER])('is deepened for %s until white is read on its pills', (...colours) => {
    const [head, middle, foot] = cardShade(colours);

    expect(leastOnPill(colours, 0.3, 0.6)).toBeLessThan(4.5);
    expect(leastOnPill(colours, head, 0.6)).toBeGreaterThanOrEqual(4.5);
    expect(leastOnPill(colours, middle, 1)).toBeGreaterThanOrEqual(4.5);
    expect(foot).toBe(0.66);
  });
});
