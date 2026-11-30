import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NoAnswerInTime, answerWithin } from './answerWithin.ts';

describe('answerWithin', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('passes on an answer that comes in time', async () => {
    await expect(answerWithin(1_000, () => Promise.resolve('closed'))).resolves.toBe('closed');
  });

  it('passes on a refusal that comes in time', async () => {
    const refused = new Error('409');

    await expect(answerWithin(1_000, () => Promise.reject(refused))).rejects.toBe(refused);
  });

  it('gives up on a call that hangs, and aborts it', async () => {
    let seen: AbortSignal | undefined;
    const answer = answerWithin(1_000, (signal) => {
      seen = signal;

      return new Promise<never>(() => undefined);
    });
    const settled = expect(answer).rejects.toBeInstanceOf(NoAnswerInTime);

    await vi.advanceTimersByTimeAsync(999);
    expect(seen?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await settled;
    expect(seen?.aborted).toBe(true);
  });
});
