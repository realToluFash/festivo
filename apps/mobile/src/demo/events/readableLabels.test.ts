import { describe, expect, it } from 'vitest';

import { UNNAMED_CURRENCY, currencyShown, zoneCityOf } from './readableLabels.ts';
import { ZONE_LISTS } from '../zoneRow/zoneRows.ts';
import { replyByHint, replyByInTell, replyByRow, replyBySaved } from './ReplyBy.ts';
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

describe('Reply by on an event in Lagos', () => {
  const now = new Date('2026-11-03T09:41:00Z');

  it('names Lagos in the row, the hint, the saved line and Tell guests', () => {
    const timeZone = 'Africa/Lagos';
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
