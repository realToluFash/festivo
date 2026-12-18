import { describe, expect, it } from 'vitest';

import { UNNAMED_CURRENCY, currencyShown, zoneCityOf } from './readableLabels.ts';
import { ZONE_LISTS } from '../zoneRow/zoneRows.ts';
import { readableSampleOf, wallOf } from './EventsModel.ts';
import { replyByHint, replyByInTell, replyByRow, replyBySaved } from './ReplyBy.ts';
import { sampleEvent } from './EventsSample.ts';
import { REPLY_BY } from '../guests/GuestsSample.ts';

describe('zoneCityOf', () => {
  it('names the city alone, as the Time zone field does', () => {
    expect(zoneCityOf('Africa/Lagos')).toBe('Lagos');
    expect(zoneCityOf('Asia/Aden')).toBe('Aden');
  });

  it('follows the list’s language', () => {
    expect(zoneCityOf('Europe/Lisbon', ZONE_LISTS.fr)).toBe('Lisbonne');
    expect(zoneCityOf('Europe/Lisbon', ZONE_LISTS.pt)).toBe('Lisboa');
  });

  it('falls back to the last part of the ID, underscores as spaces', () => {
    expect(zoneCityOf('America/Argentina/Rio_Gallegos')).toBe('Rio Gallegos');
  });

  it('has nothing to name without a zone', () => {
    expect(zoneCityOf('')).toBeNull();
  });
});

describe('currencyShown', () => {
  it('names the currency, then its code once', () => {
    expect(currencyShown('NGN')).toBe('Nigerian Naira (NGN)');
    expect(currencyShown('NGN', 'fr')).toBe('naira nigérian (NGN)');
  });

  it('shows a code nothing names once, with the retired notice', () => {
    expect(currencyShown(UNNAMED_CURRENCY)).toBe('ZWL (no longer in use)');
  });

  it('keeps a blank currency blank', () => {
    expect(currencyShown('')).toBeNull();
  });
});

describe('readableSampleOf', () => {
  const wedding = {
    timeZone: 'Europe/London',
    currency: 'GBP',
    startsAt: '2026-11-14T14:00:00Z',
    endsAt: '2026-11-14T23:00:00Z',
  };

  it('moves the sample to Lagos and naira at the same wall times', () => {
    const moved = readableSampleOf(wedding, 'lagos');

    expect(moved).toMatchObject({ timeZone: 'Africa/Lagos', currency: 'NGN' });
    expect(wallOf(moved.startsAt, moved.timeZone)).toEqual({ date: '2026-11-14', time: '14:00' });
  });

  it('moves it to a zone the list lacks and a code nothing names', () => {
    expect(readableSampleOf(wedding, 'zoneUnlisted')).toMatchObject({
      timeZone: 'America/Argentina/Rio_Gallegos',
      currency: UNNAMED_CURRENCY,
    });
  });

  it('leaves every other state’s event alone', () => {
    expect(readableSampleOf(wedding, 'currency')).toBe(wedding);
  });
});

describe('Reply by on the lagos state', () => {
  const wedding = sampleEvent('evt-wed-4');
  const now = new Date('2026-11-03T09:41:00Z');

  it('names Lagos in the row, the hint, the saved line and Tell guests', () => {
    if (wedding == null) throw new Error('the wedding sample is missing');
    const { timeZone } = readableSampleOf(wedding, 'lagos');
    const lines = [
      replyByRow(REPLY_BY, timeZone, 'en-US', now).line,
      replyByHint(timeZone, 'en-US'),
      replyBySaved(REPLY_BY, timeZone, 'en-US', now),
      replyByInTell(REPLY_BY, timeZone, 'en-US', now),
    ];

    expect(lines[0]).toBe('Reply by · Replies close at 23:59, Lagos time');
    for (const line of lines) {
      expect(line).toContain('Lagos time');
      expect(line).not.toContain('Africa/');
    }
  });
});
