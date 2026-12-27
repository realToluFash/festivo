import { describe, expect, it } from 'vitest';

import { ApiError, ERROR_TYPE_PREFIX, referenceOf } from './problem.ts';

describe('referenceOf', () => {
  it('reads the last eight characters in capitals, four and four', () => {
    expect(referenceOf('7c9e6679-7425-40de-944b-e07fa1b2c3d4')).toBe('A1B2-C3D4');
  });

  it('gives nothing when the refusal carries no id', () => {
    expect(referenceOf(undefined)).toBeNull();
    expect(referenceOf(null)).toBeNull();
    expect(referenceOf('')).toBeNull();
  });

  it('gives nothing for a tail that is not eight hex characters', () => {
    expect(referenceOf('abc')).toBeNull();
    expect(referenceOf('7c9e6679-7425-40de-944b-e07f-a1b2c3')).toBeNull();
  });
});

describe('ApiError.reference', () => {
  const refused = (correlationId?: string) =>
    new ApiError({
      type: `${ERROR_TYPE_PREFIX}recovery_nobody_to_approve`,
      title: 'Nobody can confirm this.',
      status: 409,
      ...(correlationId != null && { correlationId }),
    });

  it('is the reference of the refusal it carries', () => {
    expect(refused('7c9e6679-7425-40de-944b-e07fa1b2c3d4').reference).toBe('A1B2-C3D4');
    expect(refused().reference).toBeNull();
  });
});
