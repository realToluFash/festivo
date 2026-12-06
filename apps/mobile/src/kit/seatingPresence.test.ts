import { type ColleagueRing, chairChosenBy, chosenBy } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { ownChoiceOf, ringedBy, sayChosen } from './seatingPresence.ts';
import type { ListRow } from './seatingList.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    interpolation: { escapeValue: false },
  });
});

const ring = (name: string, chair: number | null, tone = 0): ColleagueRing => ({
  userId: name,
  name,
  initials: name.slice(0, 1),
  tone,
  editor: true,
  chair,
});

const row = (kind: 'table' | 'row' | 'seat', id: string) =>
  ({
    id,
    item: { kind, one: { id } },
    seats: 8,
    taken: 0,
    free: 8,
    seated: [],
  }) as unknown as ListRow;

describe('what a tablet planner tells colleagues they chose (sc-60716)', () => {
  const rows = [row('table', 't1'), row('row', 'r1'), row('seat', 's1')];

  it('tells a table, a row or a single seat, and one chair of a table or row', () => {
    expect(ownChoiceOf(rows, 't1', null)).toEqual({ kind: 'table', id: 't1', chair: null });
    expect(ownChoiceOf(rows, 't1', 3)).toEqual({ kind: 'table', id: 't1', chair: 3 });
    expect(ownChoiceOf(rows, 'r1', 2)).toEqual({ kind: 'row', id: 'r1', chair: 2 });
    expect(ownChoiceOf(rows, 's1', 1)).toEqual({ kind: 'seat', id: 's1', chair: null });
  });

  it('tells nothing when nothing, or an item no longer on the plan, is chosen', () => {
    expect(ownChoiceOf(rows, null, null)).toBeNull();
    expect(ownChoiceOf(rows, 'gone', null)).toBeNull();
  });
});

describe('a colleague’s choice on the floor plan (sc-60716)', () => {
  it('rings the item in the colour of whoever chose it first', () => {
    expect(ringedBy([ring('Kemi Adeyemi', null, 2), ring('Priya Shah', null, 1)])?.tone).toBe(2);
    expect(ringedBy(undefined)).toBeNull();
  });

  it('adds “chosen by {name}” to the item’s accessible name, in every locale', () => {
    const rings = [ring('Kemi Adeyemi', null)];

    expect(chosenBy(sayChosen(i18n.getFixedT('en')), 'en', 'Table 1', rings)).toBe(
      'Table 1, chosen by Kemi Adeyemi',
    );
    for (const lang of ['es', 'fr', 'pt'])
      expect(chosenBy(sayChosen(i18n.getFixedT(lang)), lang, 'Mesa 1', rings)).toContain(
        'Kemi Adeyemi',
      );
  });

  it('names who chose each chair, and leaves an unchosen item’s name as it is', () => {
    const t = sayChosen(i18n.getFixedT('en'));

    expect(chosenBy(t, 'en', 'Table 1', [])).toBe('Table 1');
    expect(chosenBy(t, 'en', 'Table 1', [ring('Kemi Adeyemi', 3)])).toBe(
      'Table 1, seat 3 chosen by Kemi Adeyemi',
    );
    expect(chairChosenBy(t, 'en', 'Table 1, seat 3', [ring('Kemi Adeyemi', 3)], 3)).toBe(
      'Table 1, seat 3, chosen by Kemi Adeyemi',
    );
    expect(chairChosenBy(t, 'en', 'Table 1, seat 2', [ring('Kemi Adeyemi', 3)], 2)).toBe(
      'Table 1, seat 2',
    );
  });
});
