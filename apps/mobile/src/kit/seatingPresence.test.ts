import { type ColleagueRing, chairChosenBy, chosenBy } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  PILL_WIDTH,
  cardRingAt,
  cardRingsOf,
  ownChoiceOf,
  ringedBy,
  sayChosen,
  seatRingsAt,
  tabletChoiceOf,
} from './seatingPresence.ts';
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

describe('a colleague’s choice on Tables and in the List, on a tablet (sc-60717)', () => {
  const rows = [row('table', 't1'), row('row', 'r1'), row('seat', 's1')];
  const choice = (over: Partial<Parameters<typeof tabletChoiceOf>[1]>) =>
    tabletChoiceOf(rows, {
      builds: false,
      arranged: { id: null, chair: null },
      manages: true,
      onTables: true,
      opened: null,
      ...over,
    });

  it('tells the card a manager opens on Tables, as a choice on the Floor plan is told', () => {
    expect(choice({ opened: { id: 't1', chair: null } })).toEqual({
      kind: 'table',
      id: 't1',
      chair: null,
    });
    expect(choice({ opened: { id: 'r1', chair: 2 } })).toEqual({ kind: 'row', id: 'r1', chair: 2 });
    expect(choice({ opened: null })).toBeNull();
  });

  it('tells nothing for a row opened in the List, nor for a viewer', () => {
    expect(choice({ onTables: false, opened: { id: 't1', chair: null } })).toBeNull();
    expect(choice({ manages: false, opened: { id: 't1', chair: null } })).toBeNull();
  });

  it('tells what Arrange chose while it builds on the Floor plan', () => {
    expect(
      choice({ builds: true, onTables: false, arranged: { id: 't1', chair: 4 }, opened: null }),
    ).toEqual({ kind: 'table', id: 't1', chair: 4 });
  });

  it('rings each later colleague 5 px further out, its pill stepped right clear of the last', () => {
    const [first, second, third] = [0, 1, 2].map(cardRingAt);

    expect([first!.out, second!.out, third!.out]).toEqual([5, 10, 15]);
    expect(second!.pillLeft - first!.pillLeft).toBeGreaterThanOrEqual(PILL_WIDTH);
    expect(third!.pillLeft - second!.pillLeft).toBeGreaterThanOrEqual(PILL_WIDTH);
  });

  it('rings only the chair a colleague chose, a second chooser of it further out', () => {
    const chairs = [
      { seat: 1, x: 10, y: 10 },
      { seat: 2, x: 40, y: 10 },
    ];
    const at = seatRingsAt(
      [ring('Julien Moreau', 2), ring('Tom Baker', null), ring('Ngozi Eze', 2)],
      chairs,
      6,
    );

    expect(at.map((one) => [one.ring.name, one.x, one.rr])).toEqual([
      ['Julien Moreau', 40, 8],
      ['Ngozi Eze', 40, 13],
    ]);
  });

  it('names two and three colleagues as the shown language joins a list', () => {
    const t = sayChosen(i18n.getFixedT('en'));

    expect(chosenBy(t, 'en', 'Table 7', [ring('Priya Shah', null), ring('Ngozi Eze', null)])).toBe(
      'Table 7, chosen by Priya Shah and Ngozi Eze',
    );
    expect(
      chosenBy(t, 'en', 'Table 4', [
        ring('Julien Moreau', null),
        ring('Tom Baker', null),
        ring('Priya Shah', null),
      ]),
    ).toBe('Table 4, chosen by Julien Moreau, Tom Baker and Priya Shah');
  });
});

describe('a card’s rings (sc-60717)', () => {
  it('keep four colleagues each, and count a fifth and later as +n on the fourth', () => {
    expect(cardRingsOf(['PS', 'AS', 'JM'])).toEqual([
      { ring: 'PS', more: 0 },
      { ring: 'AS', more: 0 },
      { ring: 'JM', more: 0 },
    ]);
    expect(cardRingsOf(['PS', 'AS', 'JM', 'TB']).at(-1)).toEqual({ ring: 'TB', more: 0 });
    expect(cardRingsOf(['PS', 'AS', 'JM', 'TB', 'NE', 'KA'])).toEqual([
      { ring: 'PS', more: 0 },
      { ring: 'AS', more: 0 },
      { ring: 'JM', more: 0 },
      { ring: 'TB', more: 2 },
    ]);
  });
});
