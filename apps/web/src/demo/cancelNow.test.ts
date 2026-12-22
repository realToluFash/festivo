import { describe, expect, it } from 'vitest';

import { type Purchase, lastDayText, nowRoute, zoneText } from './cancelNow.ts';

const GB: Purchase = {
  country: 'GB',
  boughtAt: '2026-12-10T23:30:00Z',
  renewedAt: null,
  period: 'month',
  orgZone: 'Africa/Lagos',
  informed: true,
  confirmed: null,
};
const SOON = '2026-12-18T10:00:00Z';
const LONDON_24 = { kind: 'dated', day: '2026-12-24', zone: 'Europe/London' };

describe('The immediate cancellation route (sc-201662)', () => {
  it('counts 14 days from London’s date for a UK purchase, wherever the organisation is', () => {
    expect(nowRoute(GB, SOON)).toEqual(LONDON_24);
    expect(nowRoute({ ...GB, orgZone: 'Pacific/Auckland' }, SOON)).toEqual(LONDON_24);
  });

  it('counts from the organisation’s date outside the UK, the EU and the EEA', () => {
    expect(nowRoute({ ...GB, country: 'NG' }, SOON)).toEqual({
      kind: 'dated',
      day: '2026-12-25',
      zone: 'Africa/Lagos',
    });
  });

  it('shows through the last day and ends at midnight in the governing zone', () => {
    expect(nowRoute(GB, '2026-12-24T23:59:59Z')).toEqual(LONDON_24);
    expect(nowRoute(GB, '2026-12-25T00:00:00Z')).toBeNull();
    const lagos = { ...GB, country: 'NG' };
    expect(nowRoute(lagos, '2026-12-25T22:59:59Z')).not.toBeNull();
    expect(nowRoute(lagos, '2026-12-25T23:00:00Z')).toBeNull();
  });

  it('ends at midnight London time in summer too', () => {
    const summer = { ...GB, boughtAt: '2026-06-10T12:00:00Z' };
    expect(nowRoute(summer, '2026-06-24T22:59:59Z')).not.toBeNull();
    expect(nowRoute(summer, '2026-06-24T23:00:00Z')).toBeNull();
  });

  it.each([
    ['an EU purchase', { country: 'FR' }],
    ['an EEA purchase', { country: 'NO' }],
    ['an unknown country', { country: null }],
    ['a missing notice', { informed: false }],
  ])('gives no date for %s, and no 14-day estimate hides the route', (_, change) => {
    expect(nowRoute({ ...GB, ...change }, SOON)).toEqual({ kind: 'undated' });
    expect(nowRoute({ ...GB, ...change }, '2027-01-10T09:00:00Z')).toEqual({ kind: 'undated' });
  });

  it('opens again on a UK yearly renewal only', () => {
    const renewed = { ...GB, boughtAt: '2025-12-10T23:30:00Z', renewedAt: '2026-12-10T23:30:00Z' };
    expect(nowRoute({ ...renewed, period: 'year' }, SOON)).toEqual(LONDON_24);
    expect(nowRoute(renewed, SOON)).toBeNull();
    expect(nowRoute({ ...renewed, period: 'year', country: 'NG' }, SOON)).toBeNull();
  });

  it('takes a confirmed later deadline in place of the 14 days', () => {
    const confirmed = { day: '2027-01-24', zone: 'Europe/London' };
    expect(nowRoute({ ...GB, confirmed }, '2027-01-10T09:00:00Z')).toEqual({
      kind: 'dated',
      ...confirmed,
    });
    expect(nowRoute({ ...GB, confirmed }, '2027-01-25T00:00:00Z')).toBeNull();
  });

  it('writes the day and its zone in the viewer’s language', () => {
    const last = { day: '2026-12-24', zone: 'Europe/London' };
    expect(lastDayText(last, 'en-GB')).toBe('24 December 2026');
    expect(lastDayText(last, 'fr')).toBe('24 décembre 2026');
    expect(zoneText(last, 'en-GB')).toBe('Greenwich Mean Time');
    expect(zoneText(last, 'fr')).toMatch(/Greenwich/u);
  });
});
