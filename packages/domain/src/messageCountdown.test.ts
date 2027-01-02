import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  backInTheBox,
  countdownDeadline,
  countdownEdges,
  countdownGone,
  countdownHeld,
  countdownLeft,
  countdownNow,
  countdownReads,
  countdownRunOut,
  countdownShows,
  forgetCountdowns,
  holdCountdown,
} from './messageCountdown.ts';
import { serverClock } from './serverClock.ts';

const at = (ms: number) => new Date(ms).toISOString();

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  forgetCountdowns();
});

describe('a countdown counted from when it shows (sc-134137)', () => {
  it('ends ten seconds after it first shows, however late the answer was', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'late', sendsAt: at(1_014_000) };

    countdownShows(message);
    vi.setSystemTime(1_004_000);
    countdownShows(message);

    expect(countdownDeadline(message)).toBe(at(1_010_000));
    expect(
      countdownDeadline({ ...message, sendsAt: at(1_014_000), countdownShownAt: at(1_004_000) }),
    ).toBe(at(1_010_000));
  });

  it('starts at 10 whatever Soirely’s time for it said before a page showed it (Decided, 12 Dec)', () => {
    vi.useFakeTimers({ now: 2_000_000 });
    const message = { id: 'short', sendsAt: at(2_006_000) };

    countdownShows(message);

    expect(countdownDeadline(message)).toBe(at(2_010_000));
  });

  it('ends no later than Soirely’s time for one another page showed first', () => {
    vi.useFakeTimers({ now: 2_000_000 });
    const message = { id: 'seen', sendsAt: at(2_006_000), countdownShownAt: at(1_996_000) };

    countdownShows(message);

    expect(countdownDeadline(message)).toBe(at(2_006_000));
  });

  it('keeps its own end when the report moves Soirely’s time later, and starts again for another Send now', () => {
    vi.useFakeTimers({ now: 3_000_000 });
    const message = { id: 'again', sendsAt: at(3_020_000), countdownShownAt: null };
    countdownShows(message);

    const reported = { ...message, sendsAt: at(3_017_000), countdownShownAt: at(3_007_000) };
    expect(countdownDeadline(reported)).toBe(at(3_010_000));
    expect(countdownDeadline({ ...reported, sendsAt: at(3_030_000) })).toBe(at(3_010_000));

    vi.setSystemTime(3_060_000);
    const next = { ...message, sendsAt: at(3_080_000), countdownShownAt: null };
    expect(countdownDeadline(next)).toBe(at(3_080_000));
    countdownShows(next);
    expect(countdownDeadline(next)).toBe(at(3_070_000));

    vi.setSystemTime(3_120_000);
    const reportedElsewhere = {
      ...message,
      sendsAt: at(3_128_000),
      countdownShownAt: at(3_118_000),
    };
    expect(countdownDeadline({ ...next, countdownShownAt: at(3_061_000) })).toBe(at(3_070_000));
    expect(countdownDeadline(reportedElsewhere)).toBe(at(3_128_000));
  });

  it('holds while a Cancel is on its way, through the countdown showing again, until let go', () => {
    const message = { id: 'held', sendsAt: at(4_020_000) };

    holdCountdown(message, 1);
    countdownShows({ ...message, sendsAt: at(4_012_000) });
    expect(countdownHeld(message)).toBe(1);

    holdCountdown(message, null);
    expect(countdownHeld(message)).toBeUndefined();
  });

  it('holds through the report moving Soirely’s time later', () => {
    vi.useFakeTimers({ now: 6_000_000 });
    const message = { id: 'held reported', sendsAt: at(6_020_000), countdownShownAt: null };
    countdownShows(message);

    holdCountdown(message, 1, 5_000);

    expect(
      countdownHeld({ ...message, sendsAt: at(6_017_000), countdownShownAt: at(6_007_000) }),
    ).toBe(1);
  });

  it('does not hold a later Send now on the same message', () => {
    const message = { id: 'held again', sendsAt: at(5_020_000) };

    holdCountdown(message, 4);

    expect(countdownHeld({ ...message, sendsAt: at(5_090_000) })).toBeUndefined();
  });
});

describe('what a countdown reads, on the web and in the app (sc-134137)', () => {
  const at = (iso: string) => Date.parse(iso);

  it('reads 10 when the countdown shows, however late the answer came, and counts from there', () => {
    vi.useFakeTimers({ now: at('2026-12-01T09:00:04Z') });
    const message = { id: 'm_late', sendsAt: '2026-12-01T09:00:20Z' };

    countdownShows(message);

    expect(countdownReads(message)).toBe(10);
    vi.setSystemTime(at('2026-12-01T09:00:13.500Z'));
    expect(countdownReads(message)).toBe(1);
  });

  it('reads 10 when it first shows fourteen seconds after the press, and never goes back up once Soirely hears of it (Decided, 12 Dec)', () => {
    vi.useFakeTimers({ now: at('2026-12-01T09:30:14Z') });
    const message = { id: 'm_slow', sendsAt: '2026-12-01T09:30:20Z', countdownShownAt: null };

    countdownShows(message);
    expect(countdownReads(message)).toBe(10);

    vi.setSystemTime(at('2026-12-01T09:30:17Z'));
    const reported = {
      ...message,
      sendsAt: '2026-12-01T09:30:25Z',
      countdownShownAt: '2026-12-01T09:30:15Z',
    };
    expect(countdownReads(reported)).toBe(7);

    vi.setSystemTime(at('2026-12-01T09:30:23.500Z'));
    expect(countdownReads(reported)).toBe(1);
  });

  it('never goes back up when read again from the send answer after a reported one (lead on PR #6397)', () => {
    vi.useFakeTimers({ now: at('2026-12-01T10:00:02Z') });
    const sent = { id: 'm_stale', sendsAt: '2026-12-01T10:00:20Z' };
    countdownShows(sent);

    vi.setSystemTime(at('2026-12-01T10:00:04Z'));
    expect(countdownReads(sent)).toBe(8);
    const reported = {
      ...sent,
      sendsAt: '2026-12-01T10:00:15Z',
      countdownShownAt: '2026-12-01T10:00:03Z',
    };
    expect(countdownDeadline(reported)).toBe('2026-12-01T10:00:12.000Z');

    expect(countdownReads(sent)).toBe(8);
    expect(countdownReads(reported)).toBe(8);
    expect(countdownDeadline(sent)).toBe('2026-12-01T10:00:12.000Z');
  });

  it('holds while a Cancel is on its way, and carries on from the time left when it fails', () => {
    vi.useFakeTimers({ now: at('2026-12-01T10:00:00Z') });
    const message = { id: 'm_held', sendsAt: '2026-12-01T10:00:20Z' };
    countdownShows(message);

    holdCountdown(message, 1);
    vi.setSystemTime(at('2026-12-01T10:00:12Z'));
    expect(countdownReads(message)).toBe(1);

    holdCountdown(message, null);
    vi.setSystemTime(at('2026-12-01T10:00:06Z'));
    expect(countdownReads(message)).toBe(4);
  });

  it('carries on by itself once the hold has lasted as long as the Cancel waits, answered or not (sc-138230)', () => {
    vi.useFakeTimers({ now: at('2026-12-01T11:00:00Z') });
    const message = { id: 'm_unanswered', sendsAt: '2026-12-01T11:00:20Z' };
    countdownShows(message);

    holdCountdown(message, 8, 5_000);
    vi.setSystemTime(at('2026-12-01T11:00:04.900Z'));
    expect(countdownReads(message)).toBe(8);

    vi.setSystemTime(at('2026-12-01T11:00:05Z'));
    expect(countdownReads(message)).toBe(5);
  });

  it('goes down a second at a time and never back up, however the clock is measured again while it counts', () => {
    vi.useFakeTimers({ now: at('2026-12-01T12:00:00Z') });
    const message = { id: 'm_steady', sendsAt: '2026-12-01T12:00:20Z' };
    const offset = vi.spyOn(serverClock, 'offset').mockReturnValue(0);
    countdownShows(message);
    const readAt = (device: number, measured: number) => {
      offset.mockReturnValue(measured);
      vi.setSystemTime(at('2026-12-01T12:00:00Z') + device);

      return countdownReads(message);
    };

    const read = [
      readAt(0, 0),
      readAt(1_000, 1_800),
      readAt(2_000, -900),
      readAt(3_000, 2_400),
      readAt(4_000, 0),
      readAt(9_100, -1_700),
      readAt(9_900, 1_200),
      readAt(10_000, 900),
    ];

    expect(read).toEqual([10, 9, 8, 7, 6, 1, 1, 0]);
  });

  it('reads its end once it has run out, or with no time to count to: 0 on the web, 1 in the app', () => {
    const over = { id: 'm_over', sendsAt: '2026-12-01T11:00:10Z' };
    const going = { id: 'm_going', sendsAt: null };

    vi.useFakeTimers({ now: at('2026-12-01T11:00:12Z') });

    expect(countdownReads(over)).toBe(0);
    expect(countdownReads(over, { lowest: 1 })).toBe(1);
    expect(countdownReads(going)).toBe(0);
    expect(countdownReads(going, { lowest: 1 })).toBe(1);
  });
});

describe('a list row counting down with its message (sc-134137)', () => {
  const at = (iso: string) => Date.parse(iso);

  it('gives a moment for each second a countdown not yet showing here changes, and for its end', () => {
    vi.useFakeTimers({ now: at('2026-12-01T08:59:59Z') });
    const edges = countdownEdges([{ id: 'm_list', sendsAt: '2026-12-01T09:00:10Z' }]);

    expect(edges).toHaveLength(10);
    expect(Math.min(...edges)).toBe(at('2026-12-01T09:00:01Z'));
    expect(Math.max(...edges)).toBe(at('2026-12-01T09:00:10Z'));
  });

  it('times each second on the clock as it now reads, after the clock is measured again', () => {
    vi.useFakeTimers({ now: at('2026-12-01T13:00:00Z') });
    const message = { id: 'm_row', sendsAt: '2026-12-01T13:00:20Z' };
    const offset = vi.spyOn(serverClock, 'offset').mockReturnValue(0);
    countdownShows(message);
    offset.mockReturnValue(1_800);
    const edges = countdownEdges([message]);

    expect(edges).toHaveLength(10);
    for (const edge of edges) {
      vi.setSystemTime(edge - 1_800 - 1);
      const before = countdownReads(message);
      vi.setSystemTime(edge - 1_800);

      expect(countdownReads(message)).toBe(before - 1);
    }
  });
});

describe('the ten seconds (sc-3963)', () => {
  const sendsAt = '2026-12-01T09:00:10Z';
  const at = (iso: string) => Date.parse(iso);

  it('starts at 10 and counts down by the second', () => {
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:00Z'))).toBe(10);
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:00.400Z'))).toBe(10);
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:01Z'))).toBe(9);
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:09.500Z'))).toBe(1);
  });

  it('never shows more than 10, nor below its lowest, whatever the clocks say', () => {
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:12Z'))).toBe(0);
    expect(countdownLeft(sendsAt, at('2026-12-01T09:00:12Z'), 1)).toBe(1);
    expect(countdownLeft(sendsAt, at('2026-12-01T08:59:50Z'))).toBe(10);
  });
});

describe('what a countdown says at its end (qa4 #149391 on sc-134137)', () => {
  it('reads Sending… with no Cancel once its ten seconds are over', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'over', sendsAt: at(1_010_000) };

    countdownShows(message);
    vi.setSystemTime(1_009_100);
    expect(countdownNow(message)).toEqual({ sending: false, count: 1 });
    vi.setSystemTime(1_010_000);
    expect(countdownNow(message)).toEqual({ sending: true });
  });

  it('holds at Sending in 1… while a Cancel is on its way, past its ten seconds', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'held', sendsAt: at(1_010_000) };

    countdownShows(message);
    vi.setSystemTime(1_009_100);
    holdCountdown(message, 1, 5_000);
    vi.setSystemTime(1_012_000);
    expect(countdownNow(message)).toEqual({ sending: false, count: 1 });
    vi.setSystemTime(1_014_200);
    expect(countdownNow(message)).toEqual({ sending: true });
  });

  it('reads Sending… for a message Soirely gave no time', () => {
    expect(countdownNow({ id: 'none', sendsAt: null })).toEqual({ sending: true });
  });
});

describe('a countdown run out under a Cancel still on its way (sc-151896)', () => {
  it('has run out once its ten seconds are over, though the hold still shows its second', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'late-cancel', sendsAt: at(1_010_000) };

    countdownShows(message);
    vi.setSystemTime(1_007_000);
    holdCountdown(message, 3, 5_000);
    expect(countdownRunOut(message)).toBe(false);
    vi.setSystemTime(1_010_500);
    expect(countdownRunOut(message)).toBe(true);
    expect(countdownNow(message)).toEqual({ sending: false, count: 3 });
  });

  it('has not run out with seconds still left on it', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'early-cancel', sendsAt: at(1_010_000) };

    countdownShows(message);
    vi.setSystemTime(1_001_000);
    holdCountdown(message, 9, 5_000);
    vi.setSystemTime(1_006_000);
    expect(countdownRunOut(message)).toBe(false);
  });
});

describe('a countdown whose message has already gone (lead’s #171746 on sc-134137)', () => {
  it('reads Sending… at once when Soirely refuses its report, however much of its ten seconds was left', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const message = { id: 'refused', sendsAt: at(1_020_000) };

    countdownShows(message);
    vi.setSystemTime(1_002_000);
    expect(countdownNow(message)).toEqual({ sending: false, count: 8 });

    countdownGone(message);

    expect(countdownNow(message)).toEqual({ sending: true });
    expect(countdownRunOut(message)).toBe(true);
  });

  it('never starts ten seconds again for an unreported message whose time has passed, as when coming back to its conversation', () => {
    vi.useFakeTimers({ now: 1_030_000 });
    const message = { id: 'went', sendsAt: at(1_020_000), countdownShownAt: null };

    countdownShows(message);

    expect(countdownNow(message)).toEqual({ sending: true });
  });

  it('still gives the whole ten seconds to one shown with less than ten left of its twenty (Decided, 12 Dec)', () => {
    vi.useFakeTimers({ now: 1_014_000 });
    const message = { id: 'late', sendsAt: at(1_020_000), countdownShownAt: null };

    countdownShows(message);

    expect(countdownNow(message)).toEqual({ sending: false, count: 10 });
  });
});

describe('the box after a Cancel (sc-134137)', () => {
  it('puts the cancelled words first, then a blank line and what the box held', () => {
    expect(backInTheBox('Doors at 6', 'Parking\nis free')).toBe('Doors at 6\n\nParking\nis free');
  });

  it('holds the cancelled words alone when the box held only spaces or blank lines', () => {
    expect(backInTheBox('Doors at 6', '  \n\n ')).toBe('Doors at 6');
    expect(backInTheBox('Doors at 6', '')).toBe('Doors at 6');
  });
});
