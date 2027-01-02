import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import {
  UPRIGHT_HEAD_TOP,
  phoneStackedFinder,
  stackedFinder,
  uprightFinderTop,
  uprightHeadMost,
} from './scanLayout.ts';

describe('Scan a code on an upright iPad (sc-213108)', () => {
  it.each([
    ['mini', 1133, 409.5],
    ['11-inch', 1194, 440],
  ])(
    'starts the viewfinder where an iPad %s draws it, and the warning ends above it',
    (_, height, top) => {
      expect(uprightFinderTop(height, 24)).toBe(top);
      expect(24 + UPRIGHT_HEAD_TOP + uprightHeadMost(height, 24)).toBe(top - tokens.spaceMd);
    },
  );

  it.each([
    ['an iPad mini', 1133, 340],
    ['an 11-inch iPad', 1194, 340],
    ['a short window', 834, 250],
  ])('sizes the viewfinder under a stacked top for %s (sc-213264)', (_, height, side) => {
    expect(stackedFinder(height)).toBe(side);
  });
});

describe('a phone’s viewfinder under a stacked top (sc-213380)', () => {
  it('takes the room it is left, between its least and its full size', () => {
    expect(phoneStackedFinder(0)).toBe(200);
    expect(phoneStackedFinder(221.6)).toBe(221);
    expect(phoneStackedFinder(500)).toBe(248);
  });
});
