import { describe, expect, it } from 'vitest';

import { guestCoverLine } from './guestCover.ts';

const LONDON = {
  startsAt: '2027-06-11T23:30:00Z',
  endsAt: '2027-06-13T23:00:00Z',
  timeZone: 'Europe/London',
  venue: { name: 'The Landmark' },
};

describe('guestCoverLine', () => {
  it.each([
    ['en', 'Sat, Jun 12 · 00:30 · The Landmark'],
    ['es', 'sáb, 12 jun · 00:30 · The Landmark'],
    ['fr', 'sam. 12 juin · 00:30 · The Landmark'],
    ['pt', 'sáb., 12 de jun. · 00:30 · The Landmark'],
  ])('gives only the start day, in the event’s zone, in %s', (locale, line) => {
    expect(guestCoverLine(LONDON, locale)).toBe(line);
  });

  it.each([null, { name: null }, { name: '' }])(
    'ends after the time with no venue name',
    (venue) => {
      expect(guestCoverLine({ ...LONDON, venue }, 'en')).toBe('Sat, Jun 12 · 00:30');
    },
  );
});
