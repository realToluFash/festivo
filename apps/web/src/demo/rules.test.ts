import { describe, expect, it } from 'vitest';

import { foundingLineShows } from './rules.ts';

describe('the front page’s founding-offer line (sc-166422)', () => {
  it('shows through the last second of 31 Mar 2027 in UTC', () => {
    expect(foundingLineShows(Date.UTC(2026, 11, 13, 12))).toBe(true);
    expect(foundingLineShows(Date.UTC(2027, 2, 31, 23, 59, 59, 999))).toBe(true);
  });

  it('is gone from 1 Apr 2027 in UTC, wherever the visitor is', () => {
    expect(foundingLineShows(Date.UTC(2027, 3, 1))).toBe(false);
    expect(foundingLineShows(Date.UTC(2027, 3, 1, 0, 0, 1))).toBe(false);
    expect(foundingLineShows(Date.UTC(2028, 0, 1))).toBe(false);
  });
});
