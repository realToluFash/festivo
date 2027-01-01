import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PLAN_FEATURE_ORDER, isShownToBuyers } from '../../planFeatures.ts';
import { TAX_ADDED_IN, offerEndsAt, taxInDoubt } from './pricing.ts';

const API = join(import.meta.dirname, '../../../../../services/api');
const read = (path: string) => readFileSync(join(API, path), 'utf8');

describe("What a loading plan knows matches the API's own (sc-131639)", () => {
  it('includes every PlanFeature case while prices load', () => {
    const source = read('src/Enum/PlanFeature.php');

    const features = Array.from(source.matchAll(/case \w+ = '([a-z_]+)';/g), ([, value]) => value);
    expect(features.sort()).toEqual([...PLAN_FEATURE_ORDER].sort());
  });

  it('hides from buyers the features the enquiry email to staff leaves out (sc-218501)', () => {
    const source = read('src/Enum/PlanFeature.php');
    const values = new Map(
      Array.from(source.matchAll(/case (\w+) = '([a-z_]+)';/g), ([, name, value]) => [name, value]),
    );
    const list = /const array NOT_BUILT = \[([^\]]*)\];/.exec(source)?.[1];
    expect(list).toBeDefined();
    const hidden = Array.from((list ?? '').matchAll(/self::(\w+)/g), ([, name]) =>
      values.get(name),
    );

    expect(hidden.sort()).toEqual(
      PLAN_FEATURE_ORDER.filter((feature) => !isShownToBuyers(feature)).sort(),
    );
  });

  it("names the countries.yaml rows shown before tax, and each one's tax", () => {
    const source = read('config/billing/countries.yaml');
    const beforeTax = Array.from(
      source.matchAll(/^\s*([A-Z]{2}|default): \{[^}]*tax_name: (\w+), with_tax: false\b/gm),
      ([, country, taxName]) => [country, taxName],
    );

    expect(Object.fromEntries(beforeTax)).toEqual(TAX_ADDED_IN);
  });

  it("names each countries.yaml row's tax wherever prices are sold with it, except the United Kingdom (sc-219436)", () => {
    const source = read('config/billing/countries.yaml');
    const rows = Array.from(
      source.matchAll(/^\s*([A-Z]{2}): \{.*tax_name: (\w+), with_tax: (\w+),.*sold: (\w+) \}/gm),
      ([, country = '', name = '', withTax, sold]) =>
        [country, withTax === 'true' && sold === 'true' && country !== 'GB' ? name : null] as const,
    );

    expect(rows.length).toBeGreaterThan(50);
    expect(rows.map(([country]) => [country, taxInDoubt(country)])).toEqual(rows);
    expect(source).toMatch(/^default: .*tax_name: sales_tax, with_tax: true,.*sold: true/m);
    expect(taxInDoubt('BR')).toBe('sales_tax');
  });
});

describe('When a configured inclusive last start date expires', () => {
  it.each([
    ['2027-05-16', '2027-05-17T00:00:00Z'],
    ['2027-04-15', '2027-04-16T00:00:00Z'],
  ])('ends the %s offer at %s', (lastStart, midnight) => {
    expect(offerEndsAt({ discountBasisPoints: 4000, months: 12, lastStart })).toBe(
      Date.parse(midnight),
    );
  });
});
