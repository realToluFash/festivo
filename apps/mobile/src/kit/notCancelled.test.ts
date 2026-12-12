import { ApiError, ApiUnreachableError, type GuestMessageDetails } from '@soirely/api-client';
import { countdownReads, countdownShows, forgetCountdowns, holdCountdown } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { afterRefusal, overAfter, readAsStopped } from './notCancelled.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });
const read = (state: string) => ({ id: 'm_1', state }) as unknown as GuestMessageDetails;
const at = (ms: number) => new Date(ms).toISOString();
const counting = { id: 'm_1', sendsAt: at(1_010_000) };

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  countdownShows(counting);
});

afterEach(() => {
  vi.useRealTimers();
  forgetCountdowns();
});

describe('a Cancel in the ten seconds that did not stop the message (sc-134174)', () => {
  it('says to check the connection when it does not reach Soirely, Cancel still there to press', () => {
    expect(afterRefusal(null, counting, new ApiUnreachableError())).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('counts each failed Cancel, so the same words are said again', () => {
    const first = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(afterRefusal(first, counting, new ApiUnreachableError())).toEqual({
      stopped: false,
      missed: { ...first, tries: 2 },
    });
  });

  it('says it went when Soirely answers that it has gone', () => {
    expect(afterRefusal(null, counting, problem(409, 'sent'))).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('says try again in a moment for any other refusal', () => {
    expect(afterRefusal(null, counting, problem(500))).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'retry', tries: 1 },
    });
  });

  it('ends as a Cancel that worked when an earlier one had stopped it after all', () => {
    expect(afterRefusal(null, counting, problem(404))).toEqual({ stopped: true });
    expect(afterRefusal(null, counting, problem(409, 'cancelled'))).toEqual({ stopped: true });
  });

  it('says it went, never to check the connection, when its wait ends once the countdown has run out (sc-151896)', () => {
    vi.setSystemTime(1_008_000);
    holdCountdown(counting, 2, 5_000);
    vi.setSystemTime(1_010_500);

    expect(afterRefusal(null, counting, new ApiUnreachableError())).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
    expect(afterRefusal(null, counting, problem(500))).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('keeps the connection line, Cancel still there to press, when its wait ends with seconds left (sc-151896)', () => {
    vi.setSystemTime(1_002_000);
    holdCountdown(counting, 8, 5_000);
    vi.setSystemTime(1_006_000);

    expect(afterRefusal(null, counting, new ApiUnreachableError())).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('lets go of the second its Cancel held, so the countdown runs on to 0 and its It went (sc-151896)', () => {
    vi.setSystemTime(1_008_000);
    holdCountdown(counting, 2, 5_000);
    vi.setSystemTime(1_010_500);
    expect(countdownReads(counting)).toBe(2);

    afterRefusal(null, counting, new ApiUnreachableError());

    expect(countdownReads(counting)).toBeLessThanOrEqual(0);
  });

  it('turns the line into It went when the countdown reaches 0, and leaves another message’s alone', () => {
    const missed = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(overAfter(missed, 'm_1')).toEqual({ ...missed, line: 'went' });
    expect(overAfter(missed, 'm_2')).toBe(missed);
  });

  it('reads a message as stopped after all when Soirely has it Scheduled again or no longer has it', () => {
    expect(readAsStopped(read('scheduled'))).toBe(true);
    expect(readAsStopped(read('cancelled'))).toBe(true);
    expect(readAsStopped(problem(404))).toBe(true);
    expect(readAsStopped(read('sent'))).toBe(false);
    expect(readAsStopped(read('countdown'))).toBe(false);
    expect(readAsStopped(new ApiUnreachableError())).toBe(false);
  });
});
