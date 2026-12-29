import { ApiError } from '@soirely/api-client';
import type { GuestRequestRead } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TAKE_WAIT_MS, takeRequest } from './takeRequest.ts';

function refusal(status: number, code: string) {
  const problem = { type: code, title: 'No.', status };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status }));
}

describe('takeRequest', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps the requests the API answers with', async () => {
    const keep = vi.fn();
    const read = vi.fn(() => Promise.resolve());
    const requests: GuestRequestRead[] = [];

    await expect(takeRequest(() => Promise.resolve(requests), { keep, read })).resolves.toBe(
      'taken',
    );
    expect(keep).toHaveBeenCalledWith(requests);
    expect(read).not.toHaveBeenCalled();
  });

  it('gives up after 10 s with no answer, aborts the call and re-reads the floor', async () => {
    const keep = vi.fn();
    const read = vi.fn(() => Promise.resolve());
    let seen: AbortSignal | undefined;
    const answer = takeRequest(
      (signal) => {
        seen = signal;

        return new Promise<never>(() => undefined);
      },
      { keep, read },
    );

    await vi.advanceTimersByTimeAsync(TAKE_WAIT_MS - 1);
    expect(read).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(answer).resolves.toBe('failed');
    expect(TAKE_WAIT_MS).toBe(10_000);
    expect(seen?.aborted).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    expect(keep).not.toHaveBeenCalled();
  });

  it('re-reads after a 409, so the card can name who took it', async () => {
    const read = vi.fn(() => Promise.resolve());

    await expect(
      takeRequest(() => Promise.reject(refusal(409, 'request_not_taken')), { keep: vi.fn(), read }),
    ).resolves.toBe('notTaken');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('re-reads after a take of a closed request, so the card can name who closed it (sc-215491)', async () => {
    const read = vi.fn(() => Promise.resolve());

    await expect(
      takeRequest(() => Promise.reject(refusal(409, 'request_already_closed')), {
        keep: vi.fn(),
        read,
      }),
    ).resolves.toBe('takeClosed');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('says a 500 failed and re-reads', async () => {
    const read = vi.fn(() => Promise.resolve());

    await expect(
      takeRequest(() => Promise.reject(refusal(500, 'server_error')), { keep: vi.fn(), read }),
    ).resolves.toBe('failed');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('still answers when the re-read fails', async () => {
    const read = vi.fn(() => Promise.reject(new Error('offline')));

    await expect(
      takeRequest(() => Promise.reject(new Error('network')), { keep: vi.fn(), read }),
    ).resolves.toBe('failed');
  });
});
