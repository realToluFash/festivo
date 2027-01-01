import { describe, expect, it } from 'vitest';

import { longestWordAt } from './longestWord.ts';

describe('room for a line’s longest word', () => {
  it('is that of the longest word, whatever stands beside it', () => {
    expect(longestWordAt(15, 'Recordatorios de plazos')).toBe(longestWordAt(15, 'Recordatorios'));
    expect(longestWordAt(15, 'a\u00A0b')).toBe(longestWordAt(15, 'a'));
  });

  it('leaves the way in beside the words at ordinary text on a small phone, and under them at larger', () => {
    const [row, link] = [262, 110];
    const fits = (scale: number) =>
      longestWordAt(15 * scale, 'Recordatorios de plazos') + 12 + link * scale <= row;

    expect([1, 1.12, 1.35].map(fits)).toEqual([true, true, false]);
  });
});
