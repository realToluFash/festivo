import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';
import { importKeyEnds, importKeyFor } from './guestImportKey.ts';

function refusal(status: number): ApiError {
  return new ApiError({ type: 'about:blank', title: 'refused', status });
}

describe('The key a guest import press sends (sc-127254)', () => {
  it('is the same key again while the rows sent stay the same, and a new one when they change', () => {
    const first = importKeyFor(null, 'a');

    expect(importKeyFor(first, 'a').key).toBe(first.key);
    expect(importKeyFor(first, 'b').key).not.toBe(first.key);
  });

  it('ends after a 201, a 403 and a 422, and is kept after a lost answer, a 5xx and a 409', () => {
    expect(importKeyEnds(undefined)).toBe(true);
    expect(importKeyEnds(refusal(403))).toBe(true);
    expect(importKeyEnds(refusal(422))).toBe(true);
    expect(importKeyEnds(new TypeError('Failed to fetch'))).toBe(false);
    expect(importKeyEnds(refusal(504))).toBe(false);
    expect(importKeyEnds(refusal(409))).toBe(false);
  });
});
