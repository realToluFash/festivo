import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  type EnterpriseView,
  OFFER,
  PERIODS,
  PRICING_WORDS,
  type PlanPrice,
  RELEASE_FIXTURE,
  amountText,
  amountsHeld,
  countryOptions,
  enterpriseView,
  introductoryPrice,
  lastStartFrom,
  lastStartDate,
  mayLackRate,
  offerShows,
  pageLangOf,
  planPrice,
  providerRate,
  rowOf,
  startCountry,
  talkHref,
  taxLineShows,
} from './pricing.ts';

const enterprise = (country: string, providerSays = true) =>
  planPrice('enterprise', rowOf(country), providerRate(country, providerSays), true)!;

const written = (price: PlanPrice, country: string, lang: 'en' | 'fr' = 'en') => ({
  month: amountText(price.month.value, rowOf(country).currency, lang),
  year: amountText(price.year.value, rowOf(country).currency, lang),
  plus: price.month.plus,
});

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

  it('shows Enterprise with the provider’s tax where the row has with_tax, as Compare plans does', () => {
    expect(written(enterprise('GB'), 'GB')).toEqual({
      month: '£238.80',
      year: '£2,388',
      plus: null,
    });
    expect(written(enterprise('NG'), 'NG')).toEqual({
      month: '$267.68',
      year: '$2,676.75',
      plus: null,
    });
    expect(written(enterprise('FR'), 'FR', 'fr').month).toMatch(/^274,80\s€$/);
    expect(taxLineShows(enterprise('GB'), rowOf('GB'))).toBe(true);
  });

  it('shows it before tax, plus the tax’s name, with no tax line, in the US, CA, or where the provider cannot say', () => {
    expect(written(enterprise('US'), 'US')).toEqual({
      month: '$249',
      year: '$2,490',
      plus: 'sales_tax',
    });
    expect(enterprise('CA').month.plus).toBe('gst');
    expect(written(enterprise('GB', false), 'GB')).toEqual({
      month: '£199',
      year: '£1,990',
      plus: 'vat',
    });
    for (const country of ['US', 'CA'])
      expect(taxLineShows(enterprise(country), rowOf(country))).toBe(false);
    expect(taxLineShows(enterprise('GB', false), rowOf('GB'))).toBe(false);
  });

  it('writes amounts in the language’s number tag, never the browser’s region (sc-39398)', () => {
    expect(amountText(249, 'USD', 'en')).toBe('$249');
    expect(amountText(2490, 'USD', 'fr')).toMatch(/^2\s490\s\$US$/);
  });

  it('shows Free as nothing to add tax to, and no Enterprise price where the catalogue publishes none', () => {
    expect(planPrice('free', rowOf('US'), null, true)?.month).toEqual({ value: 0, plus: null });
    expect(planPrice('enterprise', rowOf('GB'), 2000, false)).toBeNull();
    expect(taxLineShows(null, rowOf('GB'))).toBe(false);
  });
});

describe('Euro prices held (sc-202137)', () => {
  it('withholds every country billed in EUR, and no other', () => {
    for (const country of ['FR', 'DE', 'IE']) {
      expect(amountsHeld(rowOf(country), true)).toBe(true);
      expect(amountsHeld(rowOf(country), false)).toBe(false);
    }
    for (const country of ['GB', 'US', 'NG']) expect(amountsHeld(rowOf(country), true)).toBe(false);
  });
});

describe('The introductory offer (sc-127912, sc-197107)', () => {
  it('shows in every country plans are sold in, and in none they are not (sc-158800)', () => {
    const now = Date.UTC(2026, 11, 6);
    for (const sold of ['GB', 'IE', 'NG', 'US', 'KE']) expect(offerShows(sold, now)).toBe(true);
    expect(offerShows('CU', now)).toBe(false);
  });

  it('ends 90 calendar days after the release date, inclusive: 15 Apr 2027 for QA’s fixture', () => {
    expect(lastStartFrom(RELEASE_FIXTURE)).toBe(Date.UTC(2027, 3, 15));
    expect(OFFER.lastStart).toBe(Date.UTC(2027, 3, 15));
  });

  it('shows through 15 Apr 2027 (UTC) and from 00:00 UTC on 16 Apr for no country', () => {
    expect(offerShows('GB', Date.UTC(2027, 3, 14, 12))).toBe(true);
    expect(offerShows('GB', Date.UTC(2027, 3, 15, 23, 59, 59, 999))).toBe(true);
    expect(offerShows('GB', Date.UTC(2027, 3, 16))).toBe(false);
    expect(offerShows('NG', OFFER.endsBefore)).toBe(false);
  });

  it('shows nowhere until the release date is recorded', () => {
    expect(offerShows('GB', Date.UTC(2026, 11, 6), null)).toBe(false);
  });

  it('is 60% of the standard price, to the cent, in the same form', () => {
    expect(written(introductoryPrice(enterprise('GB')), 'GB')).toEqual({
      month: '£143.28',
      year: '£1,432.80',
      plus: null,
    });
    expect(written(introductoryPrice(enterprise('NG')), 'NG')).toEqual({
      month: '$160.61',
      year: '$1,606.05',
      plus: null,
    });
    expect(written(introductoryPrice(enterprise('GB', false)), 'GB')).toEqual({
      month: '£119.40',
      year: '£1,194',
      plus: 'vat',
    });
  });

  it('writes its last start date in the page’s pattern', () => {
    expect(lastStartDate('en-GB')).toBe('15 April 2027');
    expect(lastStartDate('fr')).toBe('15 avril 2027');
  });
});

describe('The Enterprise card (sc-197107)', () => {
  const gb = { country: 'GB', rate: 2000, published: true, offer: true };
  const value = (view: EnterpriseView, side: 'now' | 'after') =>
    PERIODS.map((period) => view[side][period]?.value ?? null);

  it('shows the introductory totals with VAT and the standard totals after the offer, with the percentage', () => {
    const view = enterpriseView(gb);
    expect(view.offer).toBe('percent');
    expect(value(view, 'now')).toEqual([143.28, 1432.8]);
    expect(value(view, 'after')).toEqual([238.8, 2388]);
  });

  it('drops a period with no total with VAT in GB, and the percentage with it', () => {
    const view = enterpriseView({ ...gb, missing: ['year'] });
    expect(view.offer).toBe('standalone');
    expect(value(view, 'now')).toEqual([143.28, null]);
    expect(value(view, 'after')).toEqual([238.8, null]);
    expect(enterpriseView({ ...gb, rate: null })).toEqual({
      offer: 'standalone',
      now: {},
      after: {},
    });
  });

  it('shows no amounts and no percentage when the list price is withheld', () => {
    expect(enterpriseView({ ...gb, published: false })).toEqual({
      offer: 'standalone',
      now: {},
      after: {},
    });
  });

  it('shows the standard totals alone once the offer is over, still only with VAT in GB', () => {
    expect(value(enterpriseView({ ...gb, offer: false }), 'now')).toEqual([238.8, 2388]);
    expect(enterpriseView({ ...gb, offer: false, rate: null }).now).toEqual({});
  });

  it('keeps a price before tax outside GB where the provider cannot say the tax', () => {
    const view = enterpriseView({ country: 'FR', rate: null, published: true, offer: true });
    expect(view.offer).toBe('percent');
    expect(view.now.month?.plus).toBe('vat');
  });
});

describe('Where the page cannot know a price’s form before it loads (sc-219436)', () => {
  it('is every sold country whose prices normally come with tax, but the UK', () => {
    for (const country of ['BR', 'NG', 'FR', 'AU', 'KE']) expect(mayLackRate(country)).toBe(true);
    for (const country of ['GB', 'US', 'CA', 'RU', 'CU']) expect(mayLackRate(country)).toBe(false);
  });
});

describe('Talk to us is an email (pm, 6 Dec)', () => {
  it('writes its subject in the page language, naming the country, and the offer only where it shows', () => {
    expect(talkHref(false, 'en', 'US')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20United%20States',
    );
    expect(decodeURIComponent(talkHref(true, 'en', 'GB').split('subject=')[1]!)).toBe(
      'Soirely Enterprise, introductory offer, United Kingdom',
    );
    expect(decodeURIComponent(talkHref(true, 'fr', 'GB').split('subject=')[1]!)).toBe(
      'Soirely Enterprise, offre de lancement, Royaume-Uni',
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

describe('The page’s words', () => {
  it.each(Object.entries({ en, es, fr, pt }))('are the product’s in %s', (lang, locale) => {
    const demo = PRICING_WORDS[lang as keyof typeof PRICING_WORDS];
    const { billingAddress, title, country, countries, offerTitle, failed, loading } =
      locale.pricing;

    expect(demo).toMatchObject({
      billingLine: billingAddress,
      title,
      country,
      countries,
      offerTitle,
      failed,
      loading,
    });
  });
});
