import type { CreditRise } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { exactMoney, fillStep, money, riseUnit, shortDate, size } from './planAndBilling.ts';

const GB = 1_000_000_000;

describe('Plan and billing’s figures (sc-3934)', () => {
  it.each([
    [0, 'en', '0 MB'],
    [1.99 * GB, 'en', '1.9 GB'],
    [2.4 * GB, 'en', '2.4 GB'],
    [1.6 * GB, 'fr', '1,6 Go'],
    [999_999, 'en', '0.9 MB'],
    [1.2e12, 'en', '1.2 TB'],
    [1_999_999_999_999, 'en', '1.9 TB'],
    [2.3 * GB, 'en', '2.3 GB'],
  ])('writes %d bytes in %s as %s, rounded down', (bytes, locale, written) => {
    expect(size(bytes, locale).replace(/\s/gu, ' ')).toBe(written);
  });

  it('names the day in the zone it is given, written as the locale writes it', () => {
    expect(shortDate('2027-01-01T23:12:00+00:00', 'en-GB', 'Europe/London')).toBe('1 Jan 2027');
    expect(shortDate('2027-01-01T23:12:00+00:00', 'en-GB', 'Africa/Lagos')).toBe('2 Jan 2027');
  });

  it('groups both costs of a rising unit as every other figure on the page', () => {
    const rise: CreditRise = {
      unit: 'email',
      country: null,
      category: null,
      from: 3000,
      to: 1_000_000,
    };

    expect(riseUnit(rise, i18next.getFixedT('en'), 'en')).toBe(
      'Email, per message: from 3,000 to 1,000,000 credits',
    );
  });

  it('writes a price from its minor unit, whole amounts without decimals', () => {
    expect(money(24900, 'USD', 'en-US')).toBe('$249');
    expect(money(24950, 'GBP', 'en-GB')).toBe('£249.50');
  });

  it('writes an invoice amount to its minor unit, whole or not (sc-3940)', () => {
    expect(exactMoney(5500, 'GBP', 'en-GB')).toBe('£55.00');
    expect(exactMoney(2750, 'GBP', 'en-GB')).toBe('£27.50');
    expect(exactMoney(5500, 'USD', 'en-US')).toBe('$55.00');
    expect(exactMoney(5500, 'JPY', 'en-US')).toBe('¥5,500');
  });

  it('never fills a meter past its track, and shows anything used', () => {
    expect([fillStep(0, 5), fillStep(1, 100), fillStep(7, 5), fillStep(5, 5)]).toEqual([
      0, 1, 20, 20,
    ]);
  });
});
