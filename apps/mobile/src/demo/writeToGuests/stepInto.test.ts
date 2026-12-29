import { describe, expect, it } from 'vitest';

import { CLEAR, START_CLEAR, stepInto } from './stepInto.ts';

const BODY = { y: 100, high: 400 };

describe('bringing something into a body’s sight', () => {
  it('leaves what is wholly in sight', () => {
    expect(stepInto({ y: 200, high: 100 }, BODY)).toBe(0);
  });

  it('goes down until its end is clear of the foot', () => {
    expect(stepInto({ y: 480, high: 100 }, BODY)).toBe(480 + 100 + CLEAR - 500);
  });

  it('goes up until its start is clear of the top', () => {
    expect(stepInto({ y: 60, high: 100 }, BODY)).toBe(60 - 100 - CLEAR);
  });

  it.each([450, 380])(
    'starts at the first line of one %i tall, which has no room whole',
    (high) => {
      const step = stepInto({ y: 260, high }, BODY);

      expect(260 - step).toBe(100 + START_CLEAR);
    },
  );
});
