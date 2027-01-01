import { describe, expect, it } from 'vitest';

import {
  LIST_OUT,
  type ListPerson,
  type ListWorld,
  NO_LIST_CHOICES,
  checkList,
  listBoxWrong,
  listSettled,
  readList,
} from './seatFromList.ts';

const person = (id: string, name: string, more: Partial<ListPerson> = {}): ListPerson => ({
  id,
  name,
  host: null,
  seat: null,
  chair: null,
  party: id,
  reply: 'coming',
  unnamed: false,
  ...more,
});
const table = (id: string, name: string) => ({ id, name, chairs: 8, unusable: 0 });
const worldOf = (tables: ListWorld['tables'], people: ListPerson[]): ListWorld => ({
  tables,
  people,
  places: Object.fromEntries(tables.map((one) => [one.id, one.name])),
  country: 'GB',
});

/** The AC's worked example. */
const example = worldOf(
  [table('t4', 'Table 4'), table('t5', 'Table 5')],
  [
    person('ada', 'Ada Obi'),
    person('ada+', 'Guest of Ada Obi', { host: 'ada', reply: 'held', unnamed: true }),
    person('tunde1', 'Tunde Bello'),
    person('aisha', 'Aisha Bello'),
    person('tunde2', 'Tunde Bello', { host: 'aisha' }),
    person('kemi', 'Kemi Ade'),
    person('ngozi', 'Ngozi Eze', { reply: 'notComing' }),
  ],
);
const LIST = 'Table 4\n1. ada obi\nTunde Bello\n\nMesa 5\nNgozi Eze\nKemi Ade\nUncle Segun';
const idOf = (world: ListWorld, text: string, written: string): string => {
  const line = readList(text, world).lines.find(
    (one) => one.kind === 'name' && one.written === written,
  );

  if (line?.kind !== 'name') throw new Error(`${written} is not a name in the list`);
  return line.id;
};

describe('a pasted table list', () => {
  it('gives the same review from each of the three forms', () => {
    const forms = [
      'Table 4\nAda Obi\nKemi Ade\n\nTable 5\nAisha Bello',
      'Table 4: Ada Obi, Kemi Ade\nTable 5: Aisha Bello',
      'Ada Obi\tTable 4\nKemi Ade\tTable 4\nAisha Bello\tTable 5',
    ];
    const reviews = forms.map((text) => {
      const check = checkList(readList(text, example), NO_LIST_CHOICES, example);

      return {
        open: check.open,
        places: [...check.places].map(([id, { to }]) => [id, to]).sort(),
        left: check.left,
      };
    });

    expect(reviews[0]).toMatchObject({
      open: 0,
      places: [
        ['ada+', 't4'],
        ['ada', 't4'],
        ['aisha', 't5'],
        ['kemi', 't4'],
        ['tunde2', 't5'],
      ],
    });
    expect(reviews[1]).toEqual(reviews[0]);
    expect(reviews[2]).toEqual(reviews[0]);
  });

  it('seats 4 guests at 2 tables from the worked example, with Ngozi and Uncle Segun left out', () => {
    const read = readList(LIST, example);
    expect(checkList(read, NO_LIST_CHOICES, example).open).toBe(3);

    const settled = checkList(
      read,
      {
        ...NO_LIST_CHOICES,
        person: {
          [idOf(example, LIST, 'Tunde Bello')]: 'tunde1',
          [idOf(example, LIST, 'Uncle Segun')]: LIST_OUT,
        },
        head: { 'c:mesa 5': 't5' },
      },
      example,
    );

    expect(settled.open).toBe(0);
    expect([...settled.changed].sort()).toEqual(['ada', 'ada+', 'kemi', 'tunde1']);
    expect(settled.left.map((one) => one.name)).toEqual(['Ngozi Eze', 'Uncle Segun']);
  });

  it.each([
    ['commas', 'Table 4: Ada Obi 08031234567, Kemi Ade 08031234568', 'Table 4'],
    ['semicolons', 'Table 4: Ada Obi 08031234567; Kemi Ade 08031234568', 'Table 4'],
    ['+234', 'Table 4: Ada Obi +2348031234567, Kemi Ade +2348031234568', 'Table 4'],
    ['brackets', 'Table 4: Ada Obi (08031234567), Kemi Ade (08031234568)', 'Table 4'],
    ['a number between commas', 'Table 4: Ada Obi, 08031234567, Kemi Ade, 08031234568', 'Table 4'],
    ['an unknown heading', 'Mesa 5: Ada Obi 08031234567, Kemi Ade 08031234568', 'Mesa 5'],
    [
      'a message header and a list marker',
      '[12/03/2026, 10:20] Folake: 1. Table 4: Ada Obi 08031234567, Kemi Ade 08031234568',
      'Table 4',
    ],
  ])('reads two people with phone numbers on one line: %s', (_, text, heading) => {
    const nigeria = { ...example, country: 'NG' };

    expect(
      readList(text, nigeria).lines.map((line) => [
        line.kind,
        line.written,
        line.kind === 'name' ? line.people : [],
      ]),
    ).toEqual([
      ['head', heading, []],
      ['name', 'Ada Obi', ['ada']],
      ['name', 'Kemi Ade', ['kemi']],
    ]);
  });

  it('reads a colon before nothing but a phone number as part of the name’s line', () => {
    const text = 'Table 4\nUncle Segun: 08031234567\nAda Obi: 08031234568\nMesa 5:';

    expect(
      readList(text, { ...example, country: 'NG' }).lines.map((line) => [line.kind, line.written]),
    ).toEqual([
      ['head', 'Table 4'],
      ['name', 'Uncle Segun'],
      ['name', 'Ada Obi'],
      ['head', 'Mesa 5'],
    ]);
  });

  it('takes the second of two columns for the tables when neither has more of them', () => {
    const read = readList('Uncle Segun\tMesa 5\nAuntie Bisi\tMesa 6', example);

    expect(read.lines.flatMap((one) => (one.kind === 'head' ? [one.written] : []))).toEqual([
      'Mesa 5',
      'Mesa 6',
    ]);
  });

  it('keeps each line’s id when the plan it is read against changes', () => {
    const renamed = worldOf([table('t4', 'Garden'), table('t5', 'Mesa 5')], [...example.people]);

    expect(idOf(renamed, LIST, 'Uncle Segun')).toBe(idOf(example, LIST, 'Uncle Segun'));
  });

  it('keeps what was chosen for someone whose heading has lost its table', () => {
    const renamed = worldOf([table('t4', 'Garden'), table('t5', 'Table 5')], [...example.people]);
    const text = 'Table 4\nKemi Ade\nAda Obi';
    const chosen = {
      ...NO_LIST_CHOICES,
      out: { kemi: { from: [], given: 't4' } },
    };

    expect(listSettled(readList(text, renamed), renamed, chosen, chosen).out).toEqual(chosen.out);
  });

  describe.each([
    ['unbracketed, day first', '31/1/2027, 14:02 - Auntie: '],
    ['unbracketed, month first', '1/31/2027, 14:02 - Auntie: '],
    ['bracketed', '[14/12/2026, 12:41:03] Mama Ada: '],
    ['bracketed, 12-hour', '[12/14, 12:41 PM] Mama Ada: '],
  ])('copied with a message header, %s', (_, header) => {
    const garden = worldOf([...example.tables, table('t6', '1. Garden')], [...example.people]);

    it.each([
      'Table 4\nKemi Ade',
      'Table 4: Kemi Ade',
      'Table 4:\n1. Kemi Ade',
      '1. Garden\nKemi Ade',
      'Table 4\tKemi Ade',
      '\tTable 5\nKemi Ade\tTable 4',
      'Table 4\nAda Obi\n \nMesa 5\nKemi Ade',
    ])('reads as the messages alone: %j', (text) => {
      const copied = text.replace(/^/gmu, header);

      expect(readList(copied, garden)).toEqual(readList(text, garden));
    });

    it('seats the guest at the table and reads nothing from an empty message', () => {
      const check = checkList(
        readList(`${header}Table 4\n${header}Kemi Ade`, example),
        NO_LIST_CHOICES,
        example,
      );

      expect([...check.places]).toEqual([['kemi', { to: 't4', follows: null }]]);
      expect(check.open).toBe(0);
      expect(listBoxWrong(readList(`${header}  `, example))).toEqual({ why: 'nothing' });
    });
  });

  it('refuses nothing, over 1,000 people and more than two columns', () => {
    const wrong = (text: string) => listBoxWrong(readList(text, example));
    const names = Array.from({ length: 1001 }, (_, at) => `Guest Number${at}`);

    expect(wrong(' \n ')).toEqual({ why: 'nothing' });
    expect(wrong(['Table 4', ...names].join('\n'))).toEqual({ why: 'tooMany', count: 1001 });
    expect(wrong(['Table 4', ...names.slice(1)].join('\n'))).toBeNull();
    expect(wrong('Ada Obi\tTable 4\tFish')).toEqual({ why: 'columns', count: 3 });
  });

  it('checks 1,000 names against 1,000 guests', () => {
    const people = Array.from({ length: 1000 }, (_, at) => person(`g${at}`, `Guest Number${at}`));
    const tables = Array.from({ length: 125 }, (_, at) => table(`t${at}`, `Table ${at + 1}`));
    const world = worldOf(tables, people);
    const text = people
      .flatMap((one, at) => (at % 8 === 0 ? [`Table ${at / 8 + 1}`, one.name] : [one.name]))
      .join('\n');
    const check = checkList(readList(text, world), NO_LIST_CHOICES, world);

    expect(check.open).toBe(0);
    expect(check.changed).toHaveLength(1000);
  });
});
