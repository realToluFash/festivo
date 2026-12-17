import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PLAN_FEATURE_ORDER } from '../../planFeatures.ts';
import { FOUNDING_OFFER, TAX_ADDED_IN, offerShowsIn } from './pricing.ts';

const API = join(import.meta.dirname, '../../../../../services/api');
const read = (path: string) => readFileSync(join(API, path), 'utf8');

describe("What a loading plan knows matches the API's own (sc-131639)", () => {
  it('includes every PlanFeature case while prices load', () => {
    const source = read('src/Enum/PlanFeature.php');

    const features = Array.from(source.matchAll(/case \w+ = '([a-z_]+)';/g), ([, value]) => value);
    expect(features.sort()).toEqual([...PLAN_FEATURE_ORDER].sort());
  });

  it("names the countries.yaml rows shown before tax, and each one's tax", () => {
    const source = read('config/billing/countries.yaml');
    const beforeTax = Array.from(
      source.matchAll(/^\s*([A-Z]{2}|default): \{[^}]*tax_name: (\w+), with_tax: false\b/gm),
      ([, country, taxName]) => [country, taxName],
    );

    expect(Object.fromEntries(beforeTax)).toEqual(TAX_ADDED_IN);
  });

  it("holds FoundingOffer's discount, months and last start", () => {
    const source = read('src/Domain/Billing/Pricing/FoundingOffer.php');
    const constant = (name: string) => new RegExp(`const \\w+ ${name} = (.+);`).exec(source)?.[1];

    expect({
      discountBasisPoints: Number(constant('DISCOUNT_BASIS_POINTS')),
      months: Number(constant('MONTHS')),
      lastStart: constant('LAST_START')?.replaceAll("'", ''),
    }).toEqual(FOUNDING_OFFER);
  });
});

describe('Where a loading plan draws the founding offer (sc-158854)', () => {
  const before = Date.parse('2027-03-31T23:59:59Z');

  it('is every country sold, until 31 Mar 2027', () => {
    expect(['GB', 'IE', 'NG', 'US', 'KE'].map((country) => offerShowsIn(country, before))).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(offerShowsIn('GB', Date.parse('2027-04-01T00:00:00Z'))).toBe(false);
  });

  it('is no country not sold', () => {
    expect(offerShowsIn('IQ', before)).toBe(false);
    expect(offerShowsIn('CU', before)).toBe(false);
  });
});
