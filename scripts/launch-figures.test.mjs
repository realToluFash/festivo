import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const configured = parse(read('services/api/config/billing/countries.yaml')).tiers;

const copied = { B: [], C: [] };
for (const [, country, tier] of read('docs/ops/launch-figures/leak-watch.sql').matchAll(
  /\('([A-Z]{2})', '([BC])'\)/g,
)) {
  copied[tier].push(country);
}

describe("the leak watch's tiers are the ones Soirely bills by", () => {
  it.each(['B', 'C'])('Tier %s', (tier) => {
    expect([...copied[tier]].sort()).toEqual([...configured[tier]].sort());
  });
});

describe("the EU source report's member states", () => {
  const states = [
    ...read('docs/ops/launch-figures/eu-organisations-by-source.sql')
      .match(/eu_countries\(country_code\) AS \(([\s\S]*?)\n\),/)[1]
      .matchAll(/\('([A-Z]{2})'\)/g),
  ].map(([, country]) => country);
  const billing = parse(read('services/api/config/billing/countries.yaml')).countries;

  it('are the 27 EU member states', () => {
    expect([...states].sort()).toEqual([
      'AT',
      'BE',
      'BG',
      'CY',
      'CZ',
      'DE',
      'DK',
      'EE',
      'ES',
      'FI',
      'FR',
      'GR',
      'HR',
      'HU',
      'IE',
      'IT',
      'LT',
      'LU',
      'LV',
      'MT',
      'NL',
      'PL',
      'PT',
      'RO',
      'SE',
      'SI',
      'SK',
    ]);
  });

  it('are all countries Soirely bills in', () => {
    expect(states.filter((country) => !billing[country])).toEqual([]);
  });
});
