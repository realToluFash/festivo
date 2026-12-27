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

  it('aborts and clears the deadline when the caller cancels a hung request', async () => {
    const caller = new AbortController();
    const send = vi.fn((_signal: AbortSignal) => new Promise<never>(() => undefined));
    const answer = answerWithin(1_000, send, { signal: caller.signal });
    const cancelled = expect(answer).rejects.toBeInstanceOf(Error);

    caller.abort(new Error('Conversation closed'));

    await cancelled;
    expect(send.mock.calls[0]?.[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips the request when the caller already cancelled', async () => {
    const caller = new AbortController();
    const send = vi.fn(() => Promise.resolve('closed'));
    caller.abort(new Error('Conversation closed'));

    await expect(answerWithin(1_000, send, { signal: caller.signal })).rejects.toBe(
      caller.signal.reason,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('detaches from the caller after an answer', async () => {
    const caller = new AbortController();
    const send = vi.fn((_signal: AbortSignal) => Promise.resolve('closed'));

    await expect(answerWithin(1_000, send, { signal: caller.signal })).resolves.toBe('closed');
    caller.abort();

    expect(send.mock.calls[0]?.[0].aborted).toBe(false);
  });
});
