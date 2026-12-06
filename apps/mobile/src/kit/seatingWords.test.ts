import type { SeatingPlan } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { listRows } from './seatingList.ts';
import { freeWords } from './seatingWords.ts';

const i18n = createInstance();

const planWith = (seats: number) =>
  ({
    sections: [{ id: 's1', name: 'Dance floor' }],
    tables: [
      {
        id: 't1',
        name: 'Table 1',
        sectionId: 's1',
        shape: 'round',
        seats,
        widthCm: 180,
        lengthCm: 180,
        endSeats: 0,
        rotation: 0,
        xCm: 100,
        yCm: 300,
        unusableSeats: [],
        wheelchairSpaces: [],
        version: 1,
        changedBy: null,
        seated: [],
      },
    ],
    rows: [],
    singleSeats: [],
    guests: [],
  }) as unknown as SeatingPlan;

beforeAll(async () => {
  await i18n.init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

it.each([
  ['en', 8, 'Dance floor · 8 free'],
  ['es', 8, 'Dance floor · 8 libres'],
  ['fr', 8, 'Dance floor · 8 libres'],
  ['pt', 8, 'Dance floor · 8 livres'],
  ['en', 1, 'Dance floor · 1 free'],
  ['es', 1, 'Dance floor · 1 libre'],
  ['fr', 1, 'Dance floor · 1 libre'],
  ['pt', 1, 'Dance floor · 1 livre'],
])('reads the free seats count first in %s with %i free', (lng, seats, words) => {
  const plan = planWith(seats);
  const [row] = listRows(plan);

  expect(freeWords(i18n.getFixedT(lng), plan, row!)).toBe(words);
});
