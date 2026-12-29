import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { retryAfter } from './codeCheck.ts';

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
  it('gives a resend its wait in seconds, or null when there is none', () => {
    expect(retryAfter(refused('30'))).toBe(30);
    expect(retryAfter(refused('0'))).toBeNull();
    expect(retryAfter(refused())).toBeNull();
  });
});
