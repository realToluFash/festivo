import { describe, expect, it } from 'vitest';

import { classifyLayout } from './classify.ts';

describe('classifyLayout', () => {
  it.each([
    [393, 852, 'phone'],
    [932, 430, 'phone'],
    [0, 0, 'phone'],
    [Number.NaN, 900, 'phone'],
    [834, 1194, 'tabletPortrait'],
    [1194, 834, 'tabletLandscape'],
    [900, 700, 'tabletPortrait'],
    [600, 1194, 'phone'],
  ] as const)('%d by %d is %s', (width, height, kind) => {
    expect(classifyLayout({ width, height })).toBe(kind);
  });
});
