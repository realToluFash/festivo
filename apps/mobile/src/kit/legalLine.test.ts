import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { legalStacks, legalWordRoom } from './legalLine.ts';

describe('Terms · Privacy at the largest text sizes (sc-74249, sc-167966)', () => {
  it('sets the links one above the other only once the line is wider than its room', () => {
    const french = { terms: 180, dot: 12, privacy: 240 };

    expect(legalStacks(french, 402)).toBe(true);
    expect(legalStacks(french, 432)).toBe(false);
    expect(legalStacks(french, 0)).toBe(false);
  });

  it('stacks French at AX2 where its line is wider than its room', () => {
    expect(legalStacks({ terms: 166, dot: 3.5, privacy: 217 }, 354)).toBe(true);
  });

  it('keeps each word whole, stepping it down in the room its link leaves it, in the app and its demo', () => {
    expect(legalWordRoom(280)).toBe(256);
    expect(legalWordRoom(0)).toBe(0);
    for (const file of [join('components', 'LegalLinks.tsx'), join('demo', 'LegalLinks.tsx')]) {
      expect(readFileSync(join('src', file), 'utf8')).toMatch(
        /<CappedWholeWords[^>]*\sroom=\{legalWordRoom\(room\)\}/su,
      );
    }
  });
});
