import { followNumberLocales } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import pt from './locales/pt.json';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: Object.fromEntries(
      Object.entries({ en, es, fr, pt }).map(([code, translation]) => [code, { translation }]),
    ),
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  followNumberLocales(i18n.services.formatter!);
});

it.each([
  ['en', '8 of 10 · Stage side'],
  ['es', '8 de 10 · Stage side'],
  ['fr', '8 sur 10 · Stage side'],
  ['pt', '8 de 10 · Stage side'],
])('the List line in %s reads %s', (lng, line) => {
  const t = i18n.getFixedT(lng);
  const of = t('seating.listCount', { taken: 8, seats: 10 });

  expect(t('seating.listLine', { of, section: 'Stage side' })).toBe(line);
});
