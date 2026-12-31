import { describe, expect, it } from 'vitest';

import { followUpRefusalOf } from './guestMessages.ts';
import { ApiError } from './problem.ts';

describe('followUpRefusalOf', () => {
  const conflict = {
    type: 'https://soirely.com/errors/conflict',
    status: 409,
    title: 'Conflict',
  };

  it('uses the localised detail for a zero-recipient conflict', () => {
    const detail = 'Já não há ninguém a quem enviar a mensagem de seguimento.';
    expect(
      followUpRefusalOf(new ApiError({ ...conflict, reason: 'no_follow_up_recipients', detail })),
    ).toBe(detail);
  });

  it('leaves a closed-event conflict to the usual error handling', () => {
    expect(
      followUpRefusalOf(new ApiError({ ...conflict, detail: 'This event is closed.' })),
    ).toBeUndefined();
  });

  it('ignores a non-API error', () => {
    expect(followUpRefusalOf(new Error('Network error'))).toBeUndefined();
  });
});
