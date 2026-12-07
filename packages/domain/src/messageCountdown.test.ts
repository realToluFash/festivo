import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  countdownDeadline,
  countdownHeld,
  countdownShows,
  holdCountdown,
} from './messageCountdown.ts';

const at = (ms: number) => new Date(ms).toISOString();

afterEach(() => {
  vi.useRealTimers();
});

describe('a countdown counted from when it shows (sc-134137)', () => {
  it('ends ten seconds after it first shows, however late the answer was', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'late', sendsAt: at(1_014_000) };

    countdownShows(message);
    vi.setSystemTime(1_004_000);
    countdownShows(message);

    expect(countdownDeadline(message)).toBe(at(1_010_000));
    expect(countdownDeadline({ ...message, sendsAt: at(1_010_400) })).toBe(at(1_010_000));
  });

  it('never ends later than Soirely’s time', () => {
    vi.useFakeTimers({ now: 2_000_000 });
    const message = { id: 'short', sendsAt: at(2_006_000) };

    countdownShows(message);

    expect(countdownDeadline(message)).toBe(at(2_006_000));
  });

  it('follows Soirely’s time when it is sooner than the one counted here, and starts again for another Send now', () => {
    vi.useFakeTimers({ now: 3_000_000 });
    const message = { id: 'again', sendsAt: at(3_020_000) };
    countdownShows(message);

    expect(countdownDeadline({ ...message, sendsAt: at(3_008_000) })).toBe(at(3_008_000));

    vi.setSystemTime(3_060_000);
    const next = { ...message, sendsAt: at(3_080_000) };
    expect(countdownDeadline(next)).toBe(at(3_080_000));
    countdownShows(next);
    expect(countdownDeadline(next)).toBe(at(3_070_000));
  });

  it('holds while a Cancel is on its way, through the countdown showing again, until let go', () => {
    const message = { id: 'held', sendsAt: at(4_020_000) };

    holdCountdown(message, 1);
    countdownShows({ ...message, sendsAt: at(4_012_000) });
    expect(countdownHeld(message)).toBe(1);

    holdCountdown(message, null);
    expect(countdownHeld(message)).toBeUndefined();
  });

  it('does not hold a later Send now on the same message', () => {
    const message = { id: 'held again', sendsAt: at(5_020_000) };

    holdCountdown(message, 4);

    expect(countdownHeld({ ...message, sendsAt: at(5_090_000) })).toBeUndefined();
  });
});
