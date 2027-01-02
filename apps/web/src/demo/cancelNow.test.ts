import { describe, expect, it } from 'vitest';

import {
  type Purchase,
  WINDOWS,
  eeaLastDay,
  lastDayText,
  nowRoute,
  purchaseOf,
  readAt,
  sampleLine,
  zoneText,
} from './cancelNow.ts';

const GB: Purchase = {
  country: 'GB',
  boughtAt: '2026-12-10T23:30:00Z',
  switchedAt: null,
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
    ['a missing notice outside the UK', { country: 'NG', notice: 'unverified' }],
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

describe('When a UK window with no notice on time ends (sc-201662, pm on #205573)', () => {
  const undated = { kind: 'undated' };
  const first = { ...GB, boughtAt: '2027-02-15T23:30:00Z', notice: 'unverified' } as const;
  const leap = { ...GB, boughtAt: '2028-02-15T23:30:00Z', notice: 'unverified' } as const;
  const renewal = (one: Purchase, before: string): Purchase => ({
    ...one,
    period: 'year',
    boughtAt: before,
    renewedAt: one.boughtAt,
  });
  const late = { ...first, notice: { receivedOn: '2027-05-10' } };

  it.each<[string, Purchase, string, string]>([
    ['a first purchase', first, '2028-02-29T23:59:59Z', '2028-03-01T00:00:00Z'],
    [
      'a yearly renewal',
      renewal(first, '2026-02-15T23:30:00Z'),
      '2028-02-29T23:59:59Z',
      '2028-03-01T00:00:00Z',
    ],
    ['a 14th day of 29 February', leap, '2029-02-28T23:59:59Z', '2029-03-01T00:00:00Z'],
    [
      'a yearly renewal whose 14th day is 29 February',
      renewal(leap, '2027-02-15T23:30:00Z'),
      '2029-02-28T23:59:59Z',
      '2029-03-01T00:00:00Z',
    ],
    [
      'a late notice, its day counted as day 1',
      late,
      '2027-05-23T22:59:59Z',
      '2027-05-23T23:00:00Z',
    ],
    [
      'a late notice inside the first 14 days',
      { ...first, notice: { receivedOn: '2027-02-16' } },
      '2027-03-01T23:59:59Z',
      '2027-03-02T00:00:00Z',
    ],
    [
      'a later day given to the buyer',
      { ...late, given: '2027-06-30' },
      '2027-06-30T22:59:59Z',
      '2027-06-30T23:00:00Z',
    ],
  ])('%s: undated to the last London day, then nothing', (_, purchase, until, after) => {
    expect(nowRoute(purchase, until)).toEqual(undated);
    expect(nowRoute(purchase, after)).toBeNull();
  });

  it('stays while a possible later date is unverified, whatever the notice', () => {
    for (const notice of ['timely', 'unverified'] as const) {
      expect(nowRoute({ ...first, notice, given: 'unverified' }, '2036-01-01T00:00:00Z')).toEqual(
        undated,
      );
    }
  });
});

describe('The UK samples on a yearly plan (sc-201662)', () => {
  it.each(['gb_limit', 'gb_limit_after', 'gb_unresolved'] as const)(
    '%s: the renewal it has passed opens its own window',
    (window) => {
      const purchase = purchaseOf(window, 'year');
      expect(purchase.renewedAt).toBe('2028-02-15T23:30:00Z');
      expect(nowRoute(purchase, readAt(window))).toEqual({ kind: 'undated' });
    },
  );

  it('ends that window on 28 February 2029, and says so in the sample line', () => {
    const purchase = purchaseOf('gb_limit_after', 'year');
    expect(nowRoute(purchase, '2029-02-28T23:59:59Z')).toEqual({ kind: 'undated' });
    expect(nowRoute(purchase, '2029-03-01T00:00:00Z')).toBeNull();
    expect(sampleLine(purchase, readAt('gb_limit_after'))).toContain(
      'never shown to the buyer: 2029-02-28, Europe/London',
    );
  });

  it('leaves the monthly samples to the first purchase', () => {
    expect(purchaseOf('gb_limit', 'month').renewedAt).toBeNull();
    expect(nowRoute(purchaseOf('gb_limit_after', 'month'), readAt('gb_limit_after'))).toBeNull();
  });
});

describe('A switch from monthly to yearly (sc-201662, open on sc-134204)', () => {
  const switched: Purchase = { ...GB, period: 'year', switchedAt: '2026-12-20T23:30:00Z' };
  const YEARS_ON = '2030-01-05T10:00:00Z';

  it.each(['GB', 'CA'])('%s: undated, with the first purchase’s window over', (country) => {
    expect(nowRoute({ ...switched, country }, YEARS_ON)).toEqual({ kind: 'undated' });
  });

  it('gives a later UK yearly renewal its own window, and no other country’s', () => {
    const renewed = { ...switched, renewedAt: '2027-12-20T23:30:00Z' };
    expect(nowRoute(renewed, '2027-12-28T10:00:00Z')).toEqual({
      kind: 'dated',
      day: '2028-01-03',
      zone: 'Europe/London',
    });
    expect(nowRoute(renewed, '2028-01-04T00:00:00Z')).toBeNull();
    expect(nowRoute({ ...renewed, country: 'CA' }, YEARS_ON)).toEqual({ kind: 'undated' });
  });

  it('is not settled by a monthly renewal before it', () => {
    expect(nowRoute({ ...switched, renewedAt: '2026-12-15T23:30:00Z' }, YEARS_ON)).toEqual({
      kind: 'undated',
    });
  });

  it('takes the first purchase’s place in the EU and EEA', () => {
    const france: Purchase = { ...switched, country: 'FR', orgZone: 'Europe/Paris' };
    expect(eeaLastDay(france)?.day).toBe('2027-02-01');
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
