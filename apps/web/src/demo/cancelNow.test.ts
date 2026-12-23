import { describe, expect, it } from 'vitest';

import {
  type Purchase,
  WINDOWS,
  eeaLastDay,
  lastDayText,
  nowRoute,
  purchaseOf,
  readAt,
  zoneText,
} from './cancelNow.ts';

const GB: Purchase = {
  country: 'GB',
  boughtAt: '2026-12-10T23:30:00Z',
  renewedAt: null,
  period: 'month',
  orgZone: 'Africa/Lagos',
  notice: 'timely',
  given: null,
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
    ['an EU purchase whose notice is unverified', { country: 'FR', notice: 'unverified' }],
    ['an EEA purchase whose time zone is not listed', { country: 'NO' }],
    ['an unknown country', { country: null }],
    ['a missing notice', { notice: 'unverified' }],
  ] as const)('gives no date for %s, and no 14-day estimate hides the route', (_, change) => {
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
  });

  it.each([
    ['en', 'London time', 'Lagos time', 'New York time'],
    ['es', 'hora de Londres', 'hora de Lagos', 'hora de Nueva York'],
    ['fr', 'heure de Londres', 'heure de Lagos', 'heure de New York'],
    ['pt', 'hora de Londres', 'hora de Lagos', 'hora de Nova Iorque'],
  ] as const)('names the zone by its city in %s', (copy, london, lagos, newYork) => {
    expect(zoneText('Europe/London', copy)).toBe(london);
    expect(zoneText('Africa/Lagos', copy)).toBe(lagos);
    expect(zoneText('America/New_York', copy)).toBe(newYork);
  });
});

const FRANCE: Purchase = { ...GB, country: 'FR', orgZone: 'Europe/Paris' };
const lastDay = (change: Partial<Purchase>) => eeaLastDay({ ...FRANCE, ...change })?.day ?? null;

describe('When an EU or EEA window ends (sc-201662, Legal on sc-134204)', () => {
  const boughtAt = '2027-02-28T23:30:00Z';

  it.each([
    ['timely', '2027-04-12'],
    [{ receivedOn: '2027-05-10' }, '2027-06-21'],
    ['unverified', '2028-04-12'],
  ] as const)('adds 28 calendar days for notice %j', (notice, day) => {
    expect(lastDay({ boughtAt, notice })).toBe(day);
  });

  it('counts New Year’s Day at both ends of the outside-limit calculation', () => {
    const boughtAt = '2025-12-17T23:30:00Z';
    expect(lastDay({ boughtAt })).toBe('2026-01-29');
    expect(lastDay({ boughtAt, notice: 'unverified' })).toBe('2027-01-29');
    expect(lastDay({ boughtAt, notice: { receivedOn: '2026-12-19' } })).toBe('2027-01-29');
  });

  it('clamps the outside limit when day 14 is 29 February', () => {
    expect(lastDay({ boughtAt: '2028-02-15T12:00:00Z', notice: 'unverified' })).toBe('2029-03-28');
  });

  it.each(['2029-02-28', '2029-03-01'])(
    'uses 28 February as the anniversary for receipt on %s',
    (receivedOn) => {
      expect(lastDay({ boughtAt: '2028-02-29T12:00:00Z', notice: { receivedOn } })).toBe(
        '2029-04-11',
      );
    },
  );

  it('keeps a later day given to the buyer, and its own day over an earlier one', () => {
    expect(lastDay({ boughtAt, given: '2027-04-20' })).toBe('2027-04-20');
    expect(lastDay({ boughtAt, given: '2027-04-10' })).toBe('2027-04-12');
  });

  it.each([
    ['a possible later date is unverified', { given: 'unverified' }],
    ['the country is not recorded', { country: null }],
    ['the country’s time zone is not listed', { country: 'NO' }],
  ] as const)('is not established while %s, so the route stays', (_, change) => {
    expect(lastDay(change)).toBeNull();
    expect(nowRoute({ ...FRANCE, ...change }, '2036-01-01T00:00:00Z')).toEqual({
      kind: 'undated',
    });
  });

  it('is not restarted by an ordinary renewal', () => {
    const boughtAt = '2025-12-01T12:00:00Z';
    const renewed = { ...FRANCE, boughtAt, renewedAt: '2026-12-01T12:00:00Z' };
    expect(nowRoute({ ...renewed, period: 'year' }, '2026-12-03T12:00:00Z')).toBeNull();
  });

  it('gives each sample the route its link names, and a date never', () => {
    const shown = WINDOWS.filter((one) => one.startsWith('eu')).map((one) => [
      one,
      nowRoute(purchaseOf(one, 'month'), readAt(one))?.kind ?? 'none',
    ]);
    expect(Object.fromEntries(shown)).toEqual({
      eu: 'undated',
      eu_holiday: 'undated',
      eu_holiday_after: 'none',
      eu_late: 'undated',
      eu_late_after: 'none',
      eu_limit: 'undated',
      eu_limit_after: 'none',
      eu_unresolved: 'undated',
    });
  });
});
