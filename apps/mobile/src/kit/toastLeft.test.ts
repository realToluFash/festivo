import { describe, expect, it } from 'vitest';

import { toastLeft } from './toastLeft.ts';

describe('toastLeft (sc-186625)', () => {
  it('gives a new toast its whole lifetime', () => {
    expect(toastLeft(10_000, undefined, 5_000)).toBe(10_000);
  });

  it('counts a toast drawn again from when it first showed', () => {
    expect(toastLeft(10_000, 1_000, 4_000)).toBe(7_000);
    expect(toastLeft(10_000, 1_000, 12_000)).toBe(0);
  });
});
