import { describe, expect, it } from 'vitest';

import { CATALOGUE } from './comparePlans.ts';
import { rowOf } from './countryRows.ts';
import { planPrice } from './pricing.ts';
import { priceDiffers, tierOf, tieredCatalogue } from './priceTier.ts';

const EU_EEA =
  'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK NO IS LI'.split(
    ' ',
  );

const listed = (country: string, plan: 'solo' | 'agency') =>
  planPrice(plan, rowOf(country), null, true, country)!.month.value;

describe('Tier prices by the billing country (sc-181855)', () => {
  it('prices Solo and Agency by tier, as the AC’s picks say', () => {
    expect([listed('NG', 'solo'), listed('NG', 'agency')]).toEqual([25, 65]);
    expect([listed('BR', 'solo'), listed('BR', 'agency')]).toEqual([34, 89]);
    expect([listed('FR', 'solo'), listed('FR', 'agency')]).toEqual([45, 119]);
    expect(listed('GB', 'solo')).toBe(39);
  });

  it('prices yearly by tier and leaves Enterprise and Free alone', () => {
    const ng = tieredCatalogue(CATALOGUE, 'NG');
    expect(ng.solo.prices.USD.year).toBe(250);
    expect(tieredCatalogue(CATALOGUE, 'BR').agency.prices.USD.year).toBe(890);
    expect(ng.enterprise).toBe(CATALOGUE.enterprise);
    expect(ng.free).toBe(CATALOGUE.free);
  });

  it('puts no EU or EEA country in Tier B or C, and every tier country in USD', () => {
    for (const code of EU_EEA) expect(tierOf(code)).toBe('A');
    for (const code of ['NG', 'IN', 'BR', 'ZA']) expect(rowOf(code).currency).toBe('USD');
  });

  it('puts a country not sold in no tier', () => {
    expect(tierOf('RU')).toBeNull();
  });

  it('asks first only where the billing country’s price differs from the one shown', () => {
    expect(priceDiffers(CATALOGUE, 'solo', 'month', 'NG', 'GB')).toBe(true);
    expect(priceDiffers(CATALOGUE, 'solo', 'month', 'NG', 'KE')).toBe(false);
    expect(priceDiffers(CATALOGUE, 'solo', 'month', 'FR', 'DE')).toBe(false);
    expect(priceDiffers(CATALOGUE, 'agency', 'year', 'NG', 'BR')).toBe(true);
    expect(priceDiffers(CATALOGUE, 'solo', 'month', 'US', 'RU')).toBe(true);
  });
});
