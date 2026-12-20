import { describe, expect, it } from 'vitest';

import { foundingLineShows } from './pricing.ts';
import { supportsFitAboveAsk } from '../routes/public/frontPageFold.ts';

describe('the front page’s founding-offer line (sc-166422)', () => {
  it('shows through the last second of 15 Apr 2027 in UTC', () => {
    expect(foundingLineShows(Date.UTC(2026, 11, 13, 12))).toBe(true);
    expect(foundingLineShows(Date.UTC(2027, 3, 15, 23, 59, 59, 999))).toBe(true);
  });

  it('is gone from 16 Apr 2027 in UTC, wherever the visitor is', () => {
    expect(foundingLineShows(Date.UTC(2027, 3, 16))).toBe(false);
    expect(foundingLineShows(Date.UTC(2027, 3, 16, 0, 0, 1))).toBe(false);
    expect(foundingLineShows(Date.UTC(2028, 0, 1))).toBe(false);
  });
});

describe('the front page’s fold (sc-166422, #166522)', () => {
  const parts = { leadBottom: 380, supports: 220, ask: 44, gap: 32, window: 800 };

  it('keeps the supports above the ask while the ask still ends inside the window', () => {
    expect(supportsFitAboveAsk(parts)).toBe(true);
    expect(supportsFitAboveAsk({ ...parts, window: 708 })).toBe(true);
  });

  it('moves the ask up as soon as it would end past the window', () => {
    expect(supportsFitAboveAsk({ ...parts, window: 707 })).toBe(false);
    expect(supportsFitAboveAsk({ ...parts, supports: 420 })).toBe(false);
  });
});
