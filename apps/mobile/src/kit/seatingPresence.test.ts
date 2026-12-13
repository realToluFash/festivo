import {
  type ColleagueRing,
  NOBODY_ELSE,
  chairChosenBy,
  chose,
  chosenBy,
  listed,
  ringsOf,
} from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  CARD_GAP,
  CARD_RINGS,
  CARD_ROOM,
  CARD_ROOM_TOP,
  PILL_WIDTH,
  cardRingAt,
  cardRingReach,
  cardRingsOf,
  ownChoiceOf,
  namedOn,
  sayChosen,
  seatRingsAt,
  stackOn,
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

describe('every colleague’s ring on the tablet’s floor plan (sc-140932)', () => {
  const names = (rings: readonly ColleagueRing[]) => rings.map((one) => one.name);
  const five = ['Priya Shah', 'Ana Souza', 'Kemi Adeyemi', 'Lena Fischer', 'Yuki Tanaka'];

  it('rings two colleagues on one table, the first to choose it nearest', () => {
    const on = [ring('Priya Shah', null, 0), ring('Ana Souza', null, 1)];

    expect(names(stackOn(on, true))).toEqual(['Priya Shah', 'Ana Souza']);
  });

  it('rings five colleagues on one table, with no cap and no “+n”', () => {
    expect(
      names(
        stackOn(
          five.map((name) => ring(name, null)),
          true,
        ),
      ),
    ).toEqual(five);
  });

  it('moves each outer ring one place in when the inner of two is cleared', () => {
    const tab = (userId: string, name: string) => ({
      subscriber: `${userId}.tab`,
      userId,
      name,
      editor: true,
      active: true,
    });
    const here = [
      tab('me', 'Ngozi Eze'),
      tab('priya', 'Priya Shah'),
      tab('ana', 'Ana Souza'),
      tab('kemi', 'Kemi Adeyemi'),
    ];
    const t7 = { kind: 'table' as const, id: 't7', chair: null };
    const state = [
      { userId: 'priya', chosen: t7, since: '2026-12-09T10:00:00Z' },
      { userId: 'ana', chosen: t7, since: '2026-12-09T10:01:00Z' },
      { userId: 'kemi', chosen: t7, since: '2026-12-09T10:02:00Z' },
      { userId: 'priya', chosen: null, since: null },
    ].reduce(chose, listed(NOBODY_ELSE, here, 0));

    expect(names(stackOn(ringsOf(state, 'me', 'en')['t7'], true))).toEqual([
      'Ana Souza',
      'Kemi Adeyemi',
    ]);
  });

  it('rings a seat’s choosers on that chair from 50%, not on the table', () => {
    const on = [ring('Lena Fischer', null), ring('Sofia Rossi', 2), ring('Yuki Tanaka', 2)];

    expect(names(stackOn(on, true))).toEqual(['Lena Fischer']);
  });

  it('rings a seat’s choosers in the table’s stack below 50%, in the order each chose', () => {
    const on = [ring('Sofia Rossi', 2), ring('Lena Fischer', null), ring('Yuki Tanaka', 2)];

    expect(names(stackOn(on, false))).toEqual(['Sofia Rossi', 'Lena Fischer', 'Yuki Tanaka']);
  });

  it('rings nobody on an item nobody chose', () => {
    expect(stackOn(undefined, true)).toEqual([]);
  });

  it('rings nobody while reconnecting, then rings from who has chosen what now, in the order they chose it', () => {
    const tab = (userId: string, name: string) => ({
      subscriber: `${userId}.tab`,
      userId,
      name,
      editor: true,
      active: true,
    });
    const here = [tab('me', 'Ngozi Eze'), tab('priya', 'Priya Shah'), tab('ana', 'Ana Souza')];
    const before = [
      {
        userId: 'priya',
        chosen: { kind: 'table' as const, id: 't7', chair: null },
        since: '2026-12-09T10:00:00Z',
      },
      {
        userId: 'ana',
        chosen: { kind: 'table' as const, id: 't7', chair: null },
        since: '2026-12-09T10:01:00Z',
      },
    ].reduce(chose, listed(NOBODY_ELSE, here, 0));

    expect(ringsOf({ ...before, connection: 'lost' }, 'me', 'en')).toEqual({});

    const back = [
      {
        userId: 'ana',
        chosen: { kind: 'table' as const, id: 't7', chair: null },
        since: '2026-12-09T10:01:00Z',
      },
      { userId: 'priya', chosen: null, since: null },
    ].reduce(chose, listed({ ...NOBODY_ELSE, connection: 'lost' }, here, 1));

    expect(names(stackOn(ringsOf(back, 'me', 'en')['t7'], true))).toEqual(['Ana Souza']);
  });

  it('names in the panel each colleague who chose the whole item, in order, and none who chose only a seat', () => {
    const on = [ring('Sofia Rossi', 2), ring('Lena Fischer', null), ring('Ana Souza', null)];

    expect(names(namedOn(on))).toEqual(['Lena Fischer', 'Ana Souza']);
    expect(namedOn([ring('Yuki Tanaka', 2)])).toEqual([]);
  });
});

describe('a colleague’s choice on the floor plan (sc-60716)', () => {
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

    expect(at.rings.map((one) => [one.ring.name, one.x, one.rr])).toEqual([
      ['Julien Moreau', 40, 8],
      ['Ngozi Eze', 40, 13],
    ]);
    expect(at.mores).toEqual([]);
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

describe('five or more colleagues on one tablet card (sc-138508)', () => {
  const five = ['Priya Shah', 'Kemi Adeyemi', 'Julien Moreau', 'Tom Baker', 'Ngozi Eze'];
  const marks = (names: readonly string[]) =>
    cardRingsOf(names.map((name) => ring(name, null))).map((mark) => [
      mark.ring.name,
      mark.out,
      mark.more?.words ?? null,
    ]);

  it('rings four colleagues each, with no +n', () => {
    expect(marks(five.slice(0, 4))).toEqual([
      ['Priya Shah', 5, null],
      ['Kemi Adeyemi', 10, null],
      ['Julien Moreau', 15, null],
      ['Tom Baker', 20, null],
    ]);
  });

  it('rings the first four of five, counts the fifth as +1 after the fourth’s pill, and names all five', () => {
    const rings = five.map((name) => ring(name, null));
    const drawn = cardRingsOf(rings);

    expect(drawn.map((mark) => mark.ring.name)).toEqual(five.slice(0, 4));
    expect(drawn.slice(0, 3).every((mark) => mark.more == null)).toBe(true);
    expect(drawn[3]?.more).toEqual({ words: '+1', left: cardRingAt(3).pillLeft + 44 });
    expect(chosenBy(sayChosen(i18n.getFixedT('en')), 'en', 'Table 9', rings)).toBe(
      'Table 9, chosen by Priya Shah, Kemi Adeyemi, Julien Moreau, Tom Baker and Ngozi Eze',
    );
  });

  it('counts seven as +3', () => {
    expect(marks([...five, 'Ade Okafor', 'Lena Park']).at(-1)).toEqual(['Tom Baker', 20, '+3']);
  });

  it('rings the fifth, and drops the +n, when one of the first four clears', () => {
    expect(marks(five.filter((name) => name !== 'Kemi Adeyemi'))).toEqual([
      ['Priya Shah', 5, null],
      ['Julien Moreau', 10, null],
      ['Tom Baker', 15, null],
      ['Ngozi Eze', 20, null],
    ]);
  });

  it('keeps two full cards’ rings and pills apart, side by side and row above row', () => {
    const fourth = cardRingReach(CARD_RINGS - 1);
    const pillsAbove = -cardRingAt(CARD_RINGS - 1).pillTop;

    expect(fourth).toBe(20);
    expect(2 * fourth).toBeLessThan(2 * CARD_ROOM + CARD_GAP);
    expect(fourth + pillsAbove).toBeLessThan(CARD_ROOM + CARD_ROOM_TOP + CARD_GAP);
  });

  it('rings the first two of five about one chair and counts the rest (sc-139836)', () => {
    const at = seatRingsAt(
      five.map((name) => ring(name, 2)),
      [{ seat: 2, x: 40, y: 0 }],
      6,
    );

    expect(at.rings.map((one) => [one.ring.name, one.rr])).toEqual([
      ['Priya Shah', 8],
      ['Kemi Adeyemi', 13],
    ]);
    expect(at.mores.map((one) => one.words)).toEqual(['+3']);
  });
});

describe('four or more colleagues on one chair of a tablet card (sc-139836)', () => {
  const chairs = [{ seat: 1, x: 60, y: 20 }];
  const on = (names: string) => names.split(' ').map((name) => ring(name, 1));
  const drawn = (names: string) => {
    const { rings, mores } = seatRingsAt(on(names), chairs, 6);

    return {
      ringed: rings.map((one) => one.ring.name).join(' '),
      mores: mores.map((one) => one.words),
      tops: rings.map((one) => one.pillTop),
      more: mores[0],
    };
  };

  it('rings three with no +n', () => {
    expect(drawn('Priya Ana Julien')).toMatchObject({ ringed: 'Priya Ana Julien', mores: [] });
  });

  it('rings two of four and puts +2 where the third pill goes', () => {
    const four = drawn('Priya Ana Julien Tom');
    const three = drawn('Priya Ana Julien');

    expect(four).toMatchObject({ ringed: 'Priya Ana', mores: ['+2'] });
    expect([four.more?.pillLeft, four.more?.pillTop]).toEqual([
      seatRingsAt(on('Priya Ana Julien'), chairs, 6).rings[2]?.pillLeft,
      three.tops[2],
    ]);
  });

  it('rings two of five and counts +3, never past where three reach', () => {
    const five = drawn('Priya Ana Julien Tom Ngozi');

    expect(five).toMatchObject({ ringed: 'Priya Ana', mores: ['+3'] });
    expect(five.more?.pillTop).toBe(drawn('Priya Ana Julien').tops[2]);
  });

  it('rings all three left when one of the first two of four clears', () => {
    expect(drawn('Ana Julien Tom')).toMatchObject({ ringed: 'Ana Julien Tom', mores: [] });
  });
});
