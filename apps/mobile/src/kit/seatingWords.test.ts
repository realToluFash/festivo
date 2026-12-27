import type { SeatingPlan } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { listRows } from './seatingList.ts';
import { freeWords, noSectionLine, nowAtName, sectionLine } from './seatingWords.ts';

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

type Named = SeatingPlan['sections'][number];

it('a named section says its tables even at zero, and its seats only above it (sc-206763)', () => {
  const say = (one: Partial<Named>) =>
    sectionLine(i18n.getFixedT('en'), { rows: 0, singleSeats: 0, ...one } as Named);

  expect(say({ colour: 'olive', tables: 0, seats: 0 } as Partial<Named>)).toBe('Olive · 0 tables');
  expect(say({ colour: 'teal', tables: 3, seats: 24 } as Partial<Named>)).toBe(
    'Teal · 3 tables · 24 seats',
  );
});

it('a named section with no tables ends in the French singular (sc-206763)', () => {
  const empty = { colour: 'olive', tables: 0, rows: 0, singleSeats: 0, seats: 0 };

  expect(sectionLine(i18n.getFixedT('fr'), empty as unknown as Named)).toMatch(/ · 0 table$/);
});

it.each([
  [
    'en',
    '1 table · 1 row · 1 single seat · 1 seat',
    '2 tables · 2 rows · 2 single seats · 9 seats',
  ],
  [
    'es',
    '1 mesa · 1 fila · 1 asiento suelto · 1 asiento',
    '2 mesas · 2 filas · 2 asientos sueltos · 9 asientos',
  ],
  [
    'fr',
    '1 table · 1 rangée · 1 place isolée · 1 place',
    '2 tables · 2 rangées · 2 places isolées · 9 places',
  ],
  [
    'pt',
    '1 mesa · 1 fila · 1 lugar individual · 1 lugar',
    '2 mesas · 2 filas · 2 lugares individuais · 9 lugares',
  ],
])('No section counts what it holds in %s (sc-206763)', (lang, one, many) => {
  const t = i18n.getFixedT(lang);

  expect(noSectionLine(t, { tables: 1, rows: 1, singleSeats: 1, seats: 1 })).toBe(one);
  expect(noSectionLine(t, { tables: 2, rows: 2, singleSeats: 2, seats: 9 })).toBe(many);
});

it('No section leaves out what it has none of (sc-206763)', () => {
  const t = i18n.getFixedT('en');

  expect(noSectionLine(t, { tables: 0, rows: 1, singleSeats: 0, seats: 6 })).toBe(
    '1 row · 6 seats',
  );
  expect(noSectionLine(t, { tables: 0, rows: 0, singleSeats: 1, seats: 1 })).toBe(
    '1 single seat · 1 seat',
  );
});
