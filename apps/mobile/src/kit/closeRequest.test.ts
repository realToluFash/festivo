import { ApiError } from '@soirely/api-client';
import type { GuestRequestRead } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLOSE_WAIT_MS, closeRequest } from './closeRequest.ts';

function refusal(status: number, code: string) {
  const problem = { type: code, title: 'No.', status };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status }));
}

describe('closeRequest', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps the requests the API answers with', async () => {
    const keep = vi.fn();
    const read = vi.fn(() => Promise.resolve());
    const requests: GuestRequestRead[] = [];

    await expect(closeRequest(() => Promise.resolve(requests), { keep, read })).resolves.toBe(
      'closed',
    );
    expect(keep).toHaveBeenCalledWith(requests);
    expect(read).not.toHaveBeenCalled();
  });

  it('gives up after 10 s with no answer, aborts the call and re-reads the floor', async () => {
    const keep = vi.fn();
    const read = vi.fn(() => Promise.resolve());
    let seen: AbortSignal | undefined;
    const answer = closeRequest(
      (signal) => {
        seen = signal;

        return new Promise<never>(() => undefined);
      },
      { keep, read },
    );

    await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS - 1);
    expect(read).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(answer).resolves.toBe('failed');
    expect(CLOSE_WAIT_MS).toBe(10_000);
    expect(seen?.aborted).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    expect(keep).not.toHaveBeenCalled();
  });

  it('re-reads after a refusal, so the card can name who closed it', async () => {
    const read = vi.fn(() => Promise.resolve());

    await expect(
      closeRequest(() => Promise.reject(refusal(409, 'request_not_closed')), {
        keep: vi.fn(),
        read,
      }),
    ).resolves.toBe('notClosed');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('answers a refused plate change by its code', async () => {
    const read = vi.fn(() => Promise.resolve());

    await expect(
      closeRequest(() => Promise.reject(refusal(409, 'plate_stage_invalid')), {
        keep: vi.fn(),
        read,
      }),
    ).resolves.toBe('stage');
  });

  it('still answers when the re-read fails', async () => {
    const read = vi.fn(() => Promise.reject(new Error('offline')));

    await expect(
      closeRequest(() => Promise.reject(new Error('network')), { keep: vi.fn(), read }),
    ).resolves.toBe('failed');
  });
});
