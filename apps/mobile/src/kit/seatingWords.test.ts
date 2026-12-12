import type { SeatingPlan } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { listRows } from './seatingList.ts';
import { freeWords, nowAtName } from './seatingWords.ts';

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

it.each([
  ['en', 'Someone just took that seat. Ada Obi is now at Row B.'],
  ['es', 'Alguien acaba de ocupar ese asiento. Ada Obi tiene ahora asiento en Fila B.'],
  ['fr', 'Quelqu’un vient de prendre cette place. Ada Obi a maintenant une place à Rangée B.'],
  ['pt', 'Alguém acabou de ocupar esse lugar. Ada Obi tem agora lugar em Fila B.'],
])('says in %s where a colleague has seated the guest (sc-145506)', (lng, words) => {
  const t = i18n.getFixedT(lng);
  const place = nowAtName(t, { kind: 'row', id: 'r1', seat: 3, name: 'B' });

  expect(t('seating.raceSeated', { name: 'Ada Obi', place })).toBe(words);
});
