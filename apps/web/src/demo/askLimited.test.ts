import { describe, expect, it } from 'vitest';

import {
  SAMPLE_RETRY_AFTER,
  askAnswer,
  askLiftsAt,
  limitEndsAt,
  liftsAtWords,
  retryAfterSeconds,
  stillLimited,
} from './askLimited.ts';

const ANSWERED = Date.parse('2026-12-14T10:08:10Z');

describe('Ask an owner past its hourly limit (sc-171229)', () => {
  it('reads Retry-After only as a whole number of seconds above 0', () => {
    expect(retryAfterSeconds('1140')).toBe(1140);
    expect(retryAfterSeconds(' 60 ')).toBe(60);
    expect(retryAfterSeconds(null)).toBeNull();
    expect(retryAfterSeconds('')).toBeNull();
    expect(retryAfterSeconds('0')).toBeNull();
    expect(retryAfterSeconds('-5')).toBeNull();
    expect(retryAfterSeconds('12.5')).toBeNull();
    expect(retryAfterSeconds('Mon, 14 Dec 2026 10:27:00 GMT')).toBeNull();
  });

  it('rounds the minute up, as the API’s "Try again at 10:27 UTC" does', () => {
    expect(new Date(askLiftsAt('1100', ANSWERED) ?? 0).toISOString()).toBe(
      '2026-12-14T10:27:00.000Z',
    );
    expect(askLiftsAt('0', ANSWERED)).toBeNull();
  });

  it('writes the minute on the reader’s own clock: 10:27 in London, 11:27 in Lagos', () => {
    const at = Date.parse('2026-12-14T10:27:00Z');

    expect(liftsAtWords(at, 'en-GB', 'Europe/London')).toBe('10:27');
    expect(liftsAtWords(at, 'en-GB', 'Africa/Lagos')).toBe('11:27');
  });

  it('answers the seconds left while past the limit, and nothing once the hour has freed up', () => {
    const until = ANSWERED + 1140_000;

    expect(stillLimited(until, ANSWERED + 600_000)).toBe('540');
    expect(stillLimited(until, until)).toBeNull();
  });

  it('names the same minute on every press in the hour, even when it opened a breath before a minute', () => {
    const opened = Date.parse('2026-12-14T10:07:59.500Z');
    const until = limitEndsAt(opened);
    const first = askLiftsAt(SAMPLE_RETRY_AFTER, opened);

    expect(new Date(first ?? 0).toISOString()).toBe('2026-12-14T10:27:00.000Z');
    for (const later of [200, 600, 999, 60_000, 1_000_000]) {
      const now = opened + later;

      expect(askLiftsAt(stillLimited(until, now), now)).toBe(first);
    }
    expect(stillLimited(until, until)).toBeNull();
  });

  it('says Not sent with no minute while offline, even past the limit, as no answer came back', () => {
    const opened = Date.parse('2026-12-14T10:07:59.500Z');
    const until = limitEndsAt(opened);
    const now = opened + 60_000;

    expect(askAnswer(false, until, now)).toEqual({ sent: false, liftsAt: null });
    expect(askAnswer(false, null, now)).toEqual({ sent: false, liftsAt: null });
    expect(askAnswer(true, until, now)).toEqual({
      sent: false,
      liftsAt: askLiftsAt(SAMPLE_RETRY_AFTER, opened),
    });
    expect(askAnswer(true, until, until)).toEqual({ sent: true, liftsAt: null });
    expect(askAnswer(true, null, now)).toEqual({ sent: true, liftsAt: null });
  });
});
