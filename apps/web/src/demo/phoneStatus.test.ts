import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountStart } from './account.ts';
import { STATUS_CASES, STATUS_MS, STATUS_SAMPLES, statusSource } from './phoneStatus.ts';

describe('a number’s verification status (sc-220984)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('counts the wait from the send, through a held answer and a closed dialog', async () => {
    const [sample] = STATUS_SAMPLES.statusText;
    const source = statusSource(sample!);
    const first = source.opening();
    await vi.advanceTimersByTimeAsync(STATUS_MS);
    expect(await first).toEqual({ cooldownSeconds: 39, codeState: 'live', route: 'sms_only' });

    source.closed();
    await vi.advanceTimersByTimeAsync(10_000);
    const again = source.opening();
    await vi.advanceTimersByTimeAsync(STATUS_MS);
    expect((await again).cooldownSeconds).toBe(26);
  });

  it('has no wait left when it ended while the answer was held', async () => {
    const opening = statusSource(STATUS_SAMPLES.statusWaitEnds[0]!).opening();
    await vi.advanceTimersByTimeAsync(STATUS_MS);

    expect((await opening).cooldownSeconds).toBe(0);
  });

  it('fails until the dialog closes, then answers', async () => {
    const source = statusSource(STATUS_SAMPLES.statusFailed[0]!);
    const failed = expect(source.opening()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(STATUS_MS);
    await failed;

    source.closed();
    const again = source.opening();
    await vi.advanceTimersByTimeAsync(STATUS_MS);
    expect((await again).route).toBe('sms_only');
  });

  it('has a sample for each unverified number of its state', () => {
    for (const state of STATUS_CASES)
      expect(accountStart(state).phones.filter((row) => !row.verified)).toHaveLength(
        STATUS_SAMPLES[state].length,
      );
  });
});
