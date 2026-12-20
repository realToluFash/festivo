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

  it('are 27 countries Soirely bills in', () => {
    expect(new Set(states).size).toBe(27);
    expect(states.filter((country) => !billing[country])).toEqual([]);
  });
});
