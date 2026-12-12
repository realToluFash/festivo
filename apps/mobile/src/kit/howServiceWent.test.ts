import { ApiError } from '@soirely/api-client';
import type { ServiceEndedLine } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mayHaveEnded,
  pairsOf,
  pollServiceEnded,
  rowLabel,
  seesHowServiceWent,
} from './howServiceWent.ts';

const ENDED: ServiceEndedLine = { at: '2026-11-28T22:05:00+01:00', fired: 3, courses: 4 };

describe('a row of How service went (sc-4029)', () => {
  const columns = ['Item', 'Course', 'Got instead', 'Median wait'];

  it('pairs each heading with its figure, a cell of several lines kept apart', () => {
    expect(
      pairsOf(columns, ['Chicken', 'Mains', ['Fish · 6', 'Without Chicken · 3'], 'None']),
    ).toEqual([
      { label: 'Course', value: 'Mains' },
      { label: 'Got instead', value: 'Fish · 6\nWithout Chicken · 3' },
      { label: 'Median wait', value: 'None' },
    ]);
  });

  it('leaves out a person’s empty Median wait, in the block and read aloud', () => {
    const person = ['Mei Chen', '5', ['a', 'b'], ''];

    expect(pairsOf(columns, person).map((pair) => pair.label)).not.toContain('Median wait');
    expect(rowLabel(columns, person)).toBe('Mei Chen, Course 5, Got instead a, b');
  });
});

describe('who sees the row', () => {
  it('is whoever runs the service or reads reports', () => {
    expect(seesHowServiceWent({ permissions: ['service.manage'] })).toBe(true);
    expect(seesHowServiceWent({ permissions: ['reports.read'] })).toBe(true);
    expect(seesHowServiceWent({ permissions: ['service.work', 'events.read'] })).toBe(false);
  });
});

describe('when the row is asked for', () => {
  const event = { startsAt: '2026-11-28T17:00:00+01:00', timeZone: 'Africa/Lagos' };

  it('is from the first day in the event’s zone, not before', () => {
    expect(mayHaveEnded(event, 'draft', new Date('2026-05-28T12:00:00Z'))).toBe(false);
    expect(mayHaveEnded(event, 'live', new Date('2026-11-27T22:59:59Z'))).toBe(false);
    expect(mayHaveEnded(event, 'live', new Date('2026-11-27T23:00:00Z'))).toBe(true);
  });

  it('is still once the event is Finished', () => {
    expect(mayHaveEnded(event, 'finished', new Date('2026-12-28T12:00:00Z'))).toBe(true);
  });
});

describe('the read behind the row', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is asked again until service has ended, and never after', async () => {
    const read = vi
      .fn<() => Promise<ServiceEndedLine | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue(ENDED);
    const seen = vi.fn();
    pollServiceEnded(read, 'live', 1000, seen);
    await vi.advanceTimersByTimeAsync(1500);
    expect(seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(read).toHaveBeenCalledTimes(3);
    expect(seen).toHaveBeenCalledExactlyOnceWith(ENDED);
  });

  it('is asked once of a finished event that had no service', async () => {
    const read = vi.fn(() => Promise.resolve(null));
    pollServiceEnded(read, 'finished', 1000, vi.fn());
    await vi.advanceTimersByTimeAsync(5000);

    expect(read).toHaveBeenCalledOnce();
  });

  it.each([403, 404])('is not asked again after a %i', async (status) => {
    const read = vi.fn(() =>
      Promise.reject(new ApiError({ type: 'about:blank', title: 'Refused', status })),
    );
    pollServiceEnded(read, 'live', 1000, vi.fn());
    await vi.advanceTimersByTimeAsync(5000);

    expect(read).toHaveBeenCalledOnce();
  });

  it('is asked again after a failure, and says nothing once stopped', async () => {
    const seen = vi.fn();
    const read = vi
      .fn<() => Promise<ServiceEndedLine | null>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(ENDED);
    const stop = pollServiceEnded(read, 'finished', 1000, seen);
    await vi.advanceTimersByTimeAsync(500);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).not.toHaveBeenCalled();

    pollServiceEnded(read, 'finished', 1000, seen);
    await vi.advanceTimersByTimeAsync(10);
    expect(seen).toHaveBeenCalledOnce();
  });
});
