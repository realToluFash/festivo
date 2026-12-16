import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type LocaleCode,
  followNumberLocales,
  followPluralLocales,
  pluralLocale,
} from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import { keptLine } from '../demo/runOut/runOutTrayModel.ts';
import { placeOccupancySaid } from '../kit/seatingWords.ts';
import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import pt from './locales/pt.json';

const i18n = createInstance();

// The plural-rules and number lines of src/intl.ts, which as a whole does not load outside Hermes.
const POLYFILL = [
  ...readFileSync(join(import.meta.dirname, '../intl.ts'), 'utf8').matchAll(
    /^import '(@formatjs\/intl-(?:pluralrules|numberformat)\/[^']+)';$/gmu,
  ),
].map(([, specifier]) => specifier!);

beforeAll(async () => {
  for (const specifier of POLYFILL) await import(specifier);
  await i18n.init({
    resources: Object.fromEntries(
      Object.entries({ en, es, fr, pt }).map(([code, translation]) => [code, { translation }]),
    ),
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  followPluralLocales(i18n.services.pluralResolver);
  followNumberLocales(i18n.services.formatter!);
});

it('counts with the polyfill, not the engine', () => {
  expect(POLYFILL[0]).toBe('@formatjs/intl-pluralrules/polyfill-force.js');
  expect((Intl.PluralRules as unknown as { polyfilled?: boolean }).polyfilled).toBe(true);
});

it.each([1, 2])('uses the demo’s kept-step copy on Next for %d steps', (count) => {
  expect(i18n.t('service.next.stepsWaiting', { count })).toBe(keptLine(count));
});

it.each([
  ['es', 0, 'other'],
  ['es', 1, 'one'],
  ['es', 2, 'other'],
  ['es', 25, 'other'],
  ['es', 1_000_000, 'many'],
  ['es', 2_000_000, 'many'],
  ['es', 1_000_001, 'other'],
  ['fr', 0, 'one'],
  ['fr', 1, 'one'],
  ['fr', 2, 'other'],
  ['fr', 25, 'other'],
  ['fr', 1_000_000, 'many'],
  ['pt-PT', 0, 'other'],
  ['pt-PT', 1, 'one'],
  ['pt-PT', 2, 'other'],
  ['pt-PT', 25, 'other'],
  ['pt-PT', 1_000_000, 'many'],
  ['en', 1_000_000, 'other'],
])('reads %s %d as %s', (locale, count, category) => {
  expect(new Intl.PluralRules(locale).select(count)).toBe(category);
});

it.each([
  ['es', '1.000.000 de elementos'],
  ['fr', '1\u202f000\u202f000 d’éléments'],
  ['pt', '1\u00a0000\u00a0000 de itens'],
])('picks the _many copy for a million in %s', (lng, copy) => {
  expect(i18n.t('layouts.itemCount', { lng, count: 1_000_000 })).toBe(copy);
});

it('writes numbers with the polyfill, not the engine', () => {
  expect(POLYFILL).toContain('@formatjs/intl-numberformat/polyfill-force.js');
  expect((Intl.NumberFormat as unknown as { polyfilled?: boolean }).polyfilled).toBe(true);
});

it.each([
  ['en', 'Balance after sending: 1 credit.', 'Balance after sending: 10,000 credits.'],
  ['fr', 'Solde après envoi : 1 crédit.', 'Solde après envoi : 10 000 crédits.'],
])('writes the singular and formatted plural Tell guests balance in %s', (lng, one, many) => {
  expect(i18n.t('tellGuests.balanceAfter', { lng, count: 1 })).toBe(one);
  expect(i18n.t('tellGuests.balanceAfter', { lng, count: 10_000 })).toBe(many);
});

it.each([
  ['en', '1,000 items', '10,000 items'],
  ['es', '1000 elementos', '10.000 elementos'],
  ['fr', '1 000 éléments', '10 000 éléments'],
  ['pt', '1000 itens', '10 000 itens'],
])('writes a thousand and ten thousand as %s does', (lng, thousand, tenThousand) => {
  expect([
    i18n.t('layouts.itemCount', { lng, count: 1000 }),
    i18n.t('layouts.itemCount', { lng, count: 10_000 }),
  ]).toEqual([thousand, tenThousand]);
});

it.each([
  ['en', 'Fire mains', 'Fire mains at 1 table'],
  ['es', 'Marchar mains', 'Marchar mains en 1 mesa'],
  ['fr', 'Envoyer mains', 'Envoyer mains à 1 table'],
  ['pt', 'Mandar avançar mains', 'Mandar avançar mains em 1 mesa'],
])('drops the count from the fire button at no table in %s', (lng, none, one) => {
  expect([
    i18n.t('service.run.fireAt', { lng, course: 'mains', count: 0 }),
    i18n.t('service.run.fireAt', { lng, course: 'mains', count: 1 }),
  ]).toEqual([none, one]);
});

it.each([
  ['en', 'Table 2', ['0 of 10 seats taken', '1 of 10 seats taken', '2 of 10 seats taken']],
  [
    'es',
    'Mesa 2',
    ['0 de 10 asientos ocupados', '1 asiento ocupado de 10', '2 de 10 asientos ocupados'],
  ],
  [
    'fr',
    'Table 2',
    ['0 place occupée sur 10', '1 place occupée sur 10', '2 places occupées sur 10'],
  ],
  [
    'pt',
    'Mesa 2',
    ['0 de 10 lugares ocupados', '1 lugar ocupado de 10', '2 de 10 lugares ocupados'],
  ],
] as const)('announces occupancy for 0, 1 and 2 occupied seats in %s', (lng, name, expected) => {
  const t = i18n.getFixedT(lng);

  expect([0, 1, 2].map((taken) => placeOccupancySaid(t, name, { taken, seats: 10 }))).toEqual(
    expected.map((line) => `${name}, ${line}`),
  );
});

it.each([
  ['en', 'Table 2', '0 seats taken out of 1', '1 seat taken out of 1'],
  ['es', 'Mesa 2', '0 asientos ocupados de un total de 1', '1 asiento ocupado de un total de 1'],
  ['fr', 'Table 2', '0 place occupée sur 1', '1 place occupée sur 1'],
  ['pt', 'Mesa 2', '0 lugares ocupados de um total de 1', '1 lugar ocupado de um total de 1'],
] as const)('announces an empty and a full one-seat table in %s', (lng, name, empty, full) => {
  const t = i18n.getFixedT(lng);

  expect(placeOccupancySaid(t, name, { taken: 0, seats: 1 })).toBe(`${name}, ${empty}`);
  expect(placeOccupancySaid(t, name, { taken: 1, seats: 1 })).toBe(`${name}, ${full}`);
});

const messages = (node: unknown, path = ''): [string, string][] =>
  typeof node === 'string'
    ? [[path, node]]
    : Object.entries(node as object).flatMap(([k, v]) => messages(v, path ? `${path}.${k}` : k));

it.each(
  Object.entries({ en, es, fr, pt }).filter(
    ([code]) => new Intl.PluralRules(pluralLocale(code as LocaleCode)).select(0) === 'one',
  ),
)(
  'takes the count in a %s one-form rather than writing the digit (sc-163056)',
  (_code, catalogue) => {
    expect(
      messages(catalogue)
        .filter(
          ([key, text]) =>
            key.endsWith('_one') && /\b1\b/.test(text) && !/\{\{\s*count\b/.test(text),
        )
        .map(([key]) => key),
      'at 0 it reads «1 personne»',
    ).toEqual([]);
  },
);
