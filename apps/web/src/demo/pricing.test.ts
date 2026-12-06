import { describe, expect, it } from 'vitest';

import {
  OFFER,
  countryOptions,
  founding,
  foundingPrice,
  lastStartDate,
  offerShows,
  pageLangOf,
  planPrice,
  rowOf,
  startCountry,
  talkHref,
  writtenIn,
} from './pricing.ts';

describe('Where the Country picker starts (sc-131639)', () => {
  it('takes the region subtag of the first language', () => {
    expect(startCountry(['en-GB', 'en-US'])).toBe('GB');
    expect(startCountry(['en-NG'])).toBe('NG');
    expect(startCountry(['fr-FR'])).toBe('FR');
  });

  it('starts at the United States with no region, a region that is no country, or nothing', () => {
    expect(startCountry(['en', 'en-GB'])).toBe('US');
    expect(startCountry(['es-419'])).toBe('US');
    expect(startCountry(['fr'])).toBe('US');
    expect(startCountry([])).toBe('US');
    expect(startCountry(['not a tag'])).toBe('US');
  });

  it('shows the page in the browser’s language where Soirely speaks it, else English', () => {
    expect(pageLangOf('es-419')).toBe('es');
    expect(pageLangOf('pt-BR')).toBe('pt');
    expect(pageLangOf('ru-RU')).toBe('en');
  });
});

describe('The country’s row decides the currency, never the language', () => {
  it('reads countries.yaml, and default for a country with no row', () => {
    expect(rowOf('GB')).toEqual({ currency: 'GBP', tax: 'vat', withTax: true, sold: true });
    expect(rowOf('US').withTax).toBe(false);
    expect(rowOf('CA').withTax).toBe(false);
    expect(rowOf('ES').tax).toBe('iva');
    expect(rowOf('AU').tax).toBe('gst');
    expect(rowOf('BR')).toEqual({ currency: 'USD', tax: 'sales_tax', withTax: true, sold: true });
    for (const code of ['BY', 'CU', 'IR', 'KP', 'RU', 'SY']) expect(rowOf(code).sold).toBe(false);
  });

  it('writes the AC’s amounts in each pattern', () => {
    expect(planPrice('enterprise', 'GBP', writtenIn('en', 'en-GB'), true)).toEqual({
      month: '£199',
      year: '£1,990',
    });
    expect(planPrice('enterprise', 'USD', writtenIn('en', 'en-NG'), true)).toEqual({
      month: 'US$249',
      year: 'US$2,490',
    });
    expect(planPrice('free', 'GBP', writtenIn('en', 'en-GB'), true)).toEqual({
      month: '£0',
      year: '£0',
    });
    expect(planPrice('enterprise', 'EUR', writtenIn('fr', 'fr-FR'), true)?.month).toBe('229 €');
  });

  it('shows no Enterprise price where the catalogue publishes none', () => {
    expect(planPrice('enterprise', 'GBP', 'en-GB', false)).toBeNull();
    expect(planPrice('free', 'GBP', 'en-GB', false)).not.toBeNull();
  });
});

describe('The founding offer (sc-127912)', () => {
  it('shows for GB and NG only', () => {
    const now = Date.UTC(2026, 11, 6);
    expect(offerShows('GB', now)).toBe(true);
    expect(offerShows('NG', now)).toBe(true);
    expect(offerShows('US', now)).toBe(false);
    expect(offerShows('FR', now)).toBe(false);
  });

  it('shows through 31 Mar 2027 (UTC) and from 1 Apr for no country', () => {
    expect(offerShows('GB', Date.UTC(2027, 2, 31, 23, 59, 59))).toBe(true);
    expect(offerShows('GB', Date.UTC(2027, 3, 1))).toBe(false);
    expect(offerShows('NG', OFFER.endsBefore)).toBe(false);
  });

  it('is the list price less 40%, to the cent', () => {
    expect(founding(199)).toBe(119.4);
    expect(founding(1990)).toBe(1194);
    expect(foundingPrice('GBP', 'en-GB')).toEqual({ month: '£119.40', year: '£1,194' });
    expect(foundingPrice('USD', writtenIn('en', 'en-NG'))).toEqual({
      month: 'US$149.40',
      year: 'US$1,494',
    });
  });

  it('writes its last start date in the page’s pattern', () => {
    expect(lastStartDate('en-GB')).toBe('31 March 2027');
    expect(lastStartDate('fr')).toBe('31 mars 2027');
  });
});

describe('Talk to us is an email (pm, 6 Dec)', () => {
  it('names the offer in its subject only where it shows', () => {
    expect(talkHref(false)).toBe('mailto:support@soirely.com?subject=Soirely%20Enterprise');
    expect(talkHref(true)).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20founding%20offer',
    );
  });
});

describe('The Country picker’s list', () => {
  it('holds every ISO 3166-1 country, A to Z in the page’s language', () => {
    const all = countryOptions('fr', '');
    expect(all).toHaveLength(249);
    const names = all.map(({ name }) => name);
    expect([...names].sort(new Intl.Collator('fr').compare)).toEqual(names);
    expect(names.indexOf('Égypte')).toBeLessThan(names.indexOf('Espagne'));
  });

  it('narrows to what is typed, accents and case aside', () => {
    expect(countryOptions('en', 'nige').map(({ code }) => code)).toEqual(['NE', 'NG']);
    expect(countryOptions('fr', 'egyp').map(({ code }) => code)).toEqual(['EG']);
    expect(countryOptions('en', 'zzz')).toEqual([]);
  });
});
