import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { retryAfter, retryAfterMs } from './codeCheck.ts';

function refused(retryAfterHeader?: string): ApiError {
  const headers: Record<string, string> =
    retryAfterHeader == null ? {} : { 'Retry-After': retryAfterHeader };

  return new ApiError(
    {
      type: 'https://soirely.com/errors/too_many_attempts',
      title: 'too_many_attempts',
      status: 429,
    },
    new Response(null, { status: 429, headers }),
  );
}

describe('Retry-After on a refusal (sc-3982)', () => {
  it('reads seconds or a date, and no header or no ApiError as no wait', () => {
    expect(retryAfterMs(refused('6'))).toBe(6000);
    expect(retryAfterMs(refused(new Date(10_000).toUTCString()), 4000)).toBe(6000);
    expect(retryAfterMs(refused())).toBe(0);
    expect(retryAfterMs(refused('soon'))).toBe(0);
    expect(retryAfterMs(new TypeError('Failed to fetch'))).toBe(0);
  });

  it('gives a resend its wait in seconds, or null when there is none', () => {
    expect(retryAfter(refused('30'))).toBe(30);
    expect(retryAfter(refused('0'))).toBeNull();
    expect(retryAfter(refused())).toBeNull();
  });
});
