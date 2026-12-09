import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FEATURES_BEFORE_LOAD, FOUNDING_OFFER, TAX_ADDED_IN } from './pricing.ts';

const API = join(import.meta.dirname, '../../../../../services/api');
const read = (path: string) => readFileSync(join(API, path), 'utf8');

describe("What a loading plan knows matches the API's own (sc-131639)", () => {
  it('lists PlanFeature case by case, in its order', () => {
    const source = read('src/Enum/PlanFeature.php');

    expect(Array.from(source.matchAll(/case \w+ = '([a-z_]+)';/g), ([, value]) => value)).toEqual([
      ...FEATURES_BEFORE_LOAD,
    ]);
  });

  it("names the countries.yaml rows shown before tax, and each one's tax", () => {
    const source = read('config/billing/countries.yaml');
    const beforeTax = Array.from(
      source.matchAll(/^\s*([A-Z]{2}|default): \{[^}]*tax_name: (\w+), with_tax: false\b/gm),
      ([, country, taxName]) => [country, taxName],
    );

    expect(Object.fromEntries(beforeTax)).toEqual(TAX_ADDED_IN);
  });

  it("holds FoundingOffer's countries, discount, months and last start", () => {
    const source = read('src/Domain/Billing/Pricing/FoundingOffer.php');
    const constant = (name: string) => new RegExp(`const \\w+ ${name} = (.+);`).exec(source)?.[1];

    expect({
      countries: Array.from(constant('COUNTRIES')?.matchAll(/'([A-Z]{2})'/g) ?? [], ([, c]) => c),
      discountBasisPoints: Number(constant('DISCOUNT_BASIS_POINTS')),
      months: Number(constant('MONTHS')),
      lastStart: constant('LAST_START')?.replaceAll("'", ''),
    }).toEqual(FOUNDING_OFFER);
  });
});
