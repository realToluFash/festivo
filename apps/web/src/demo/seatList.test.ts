import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  type ListChoices as Choices,
  type ListWorld,
  NO_LIST_CHOICES as NO_CHOICES,
  LIST_OUT as OUT,
  listBoxWrong as boxWrong,
  checkList,
  listChoicesMade as choicesMade,
  readList,
  listSettled as settled,
  undoTableChoices as undoTable,
} from '@soirely/domain';
import { doneWords } from '../routes/app/events/seatFromListWords.ts';
import { LISTS, exampleUi, listStart, worldIn } from './seatListSample.ts';

const example = worldIn(exampleUi());
const wedding = worldIn(listStart('box', null).ui);

const line = (text: string, world: ListWorld, written: string): string => {
  const found = readList(text, world).lines.find(
    (one) => one.kind === 'name' && one.written === written,
  );

  if (found?.kind !== 'name') throw new Error(`${written} is not a name in the list`);
  return found.id;
};
const check = (text: string, world: ListWorld, choices: Partial<Choices> = {}) =>
  checkList(readList(text, world), { ...NO_CHOICES, ...choices }, world);
const left = (text: string, world: ListWorld, choices: Partial<Choices> = {}) =>
  check(text, world, choices).left.map((one) => one.name);
const shape = (text: string, world: ListWorld) => {
  const read = readList(text, world);

  return read.lines.map((one) =>
    one.kind === 'head'
      ? `# ${one.written} ${one.tables.length}`
      : `${one.written} ${one.people.length}`,
  );
};

describe('lines left out', () => {
  const tunde = { [line(LISTS.example, example, 'Tunde Bello')]: 'tunde1' };
  const segun = { [line(LISTS.example, example, 'Uncle Segun')]: OUT };

  it('ends the worked example with 4 guests at 2 tables and 2 lines left out', () => {
    const done = check(LISTS.example, example, {
      person: { ...tunde, ...segun },
      head: { 'c:mesa 5': 't5' },
    });

    expect(done.open).toBe(0);
    expect(done.changed).toHaveLength(4);
    expect(done.left.map((one) => one.name)).toEqual(['Ngozi Eze', 'Uncle Segun']);
    expect(doneWords(i18next.getFixedT('en'), done)).toBe(
      'Seated 4 guests at 2 tables. 2 lines left out.',
    );
  });

  it('counts the 3 people under “Mesa 5”, not the heading', () => {
    const done = check(LISTS.example, example, { person: tunde, head: { 'c:mesa 5': OUT } });

    expect(done.left.map((one) => one.name)).toEqual(['Ngozi Eze', 'Kemi Ade', 'Uncle Segun']);
    expect(done.open).toBe(0);
    expect(doneWords(i18next.getFixedT('en'), done)).toBe(
      'Seated 3 guests at 1 table. 3 lines left out.',
    );
  });

  it('adds nothing for a heading with nobody under it', () => {
    const text = 'Seating for Saturday\n\nTable 4\nKemi Ade';

    expect(left(text, example, { head: { 'c:seating for saturday': OUT } })).toEqual([]);
  });

  it('counts each person or name once', () => {
    const twice = 'Table 4\nTunde Bello\n\nMesa 5\nKemi Ade\nKemi Ade\nkemi ade';
    expect(left(twice, example, { head: { 'c:mesa 5': OUT } })).toEqual(['Kemi Ade']);

    const notComing = 'Table 4\nNgozi Eze\n\nMesa 5\nNgozi Eze';
    expect(left(notComing, example, { head: { 'c:mesa 5': OUT } })).toEqual(['Ngozi Eze']);

    const nobody = 'Table 4\nUncle Segun\nTable 5\nuncle segun';
    const read = readList(nobody, example).lines.flatMap((one) =>
      one.kind === 'name' ? [one.id] : [],
    );
    const out = check(nobody, example, {
      person: Object.fromEntries(read.map((id) => [id, OUT])),
    });
    expect(out.left).toHaveLength(1);
    expect(out.left[0]?.lines).toEqual(read);
  });

  it('does not count someone under a left-out heading whom the list also seats', () => {
    const text = 'Table 4\nKemi Ade\n\nMesa 5\nKemi Ade\nNgozi Eze';
    const done = check(text, example, { head: { 'c:mesa 5': OUT } });

    expect(done.left.map((one) => one.name)).toEqual(['Ngozi Eze']);
    expect(done.changed).toHaveLength(1);
  });

  it('counts a column heading row, and people the planner left out', () => {
    expect(left(LISTS.header, wedding, { header: OUT })).toEqual(['Name · Table']);
    expect(left(LISTS.twice, wedding, { twice: { lucia: OUT } })).toEqual(['Lucía Ortega']);
    const zoe = wedding.people.find((one) => one.name === 'Zoe Martin')?.id ?? '';
    expect(left(LISTS.moves, wedding, { out: { [zoe]: { from: [], given: 't10' } } })).toEqual([
      'Yusuf Danjuma',
      'Zoe Martin',
    ]);
  });

  it('does not count someone already at the table the list gives', () => {
    const done = check('Table 8\nAmara Diallo\nTomás Ferreira', wedding);

    expect(done.left).toEqual([]);
    expect(done.changed).toEqual(['tomas']);
  });
});

describe('which of two columns is the tables', () => {
  const heads = (text: string) =>
    readList(text, example).lines.flatMap((one) => (one.kind === 'head' ? [one.written] : []));

  it('is the one with more table names, less guest names, in either order', () => {
    expect(heads('Kemi Ade\tTable 4\nAda Obi\tTable 5')).toEqual(['Table 4', 'Table 5']);
    expect(heads('Table 4\tKemi Ade\nTable 5\tAda Obi')).toEqual(['Table 4', 'Table 5']);
  });

  it('counts guest names against a column when no table matches', () => {
    expect(heads('Mesa 4\tKemi Ade\nMesa 5\tAda Obi')).toEqual(['Mesa 4', 'Mesa 5']);
    expect(heads('Kemi Ade\tMesa 4\nAda Obi\tMesa 5')).toEqual(['Mesa 4', 'Mesa 5']);
  });

  it('is the second on a tie', () => {
    expect(heads('Uncle Segun\tMesa 4\nAuntie Bisi\tMesa 5')).toEqual(['Mesa 4', 'Mesa 5']);
    expect(heads('Table 4\tTable 5')).toEqual(['Table 5']);
  });
});

describe('the reader', () => {
  it('reads the three forms to the same review', () => {
    const forms = [
      'Table 4\nAda Obi\nTunde Bello\nTable 5\nNgozi Eze',
      'Table 4: Ada Obi, Tunde Bello\nTable 5: Ngozi Eze',
      'Ada Obi\tTable 4\nTunde Bello\tTable 4\nNgozi Eze\tTable 5',
      'Table 4\tAda Obi\nTable 4\tTunde Bello\nTable 5\tNgozi Eze',
    ].map((text) => {
      const done = check(text, example);
      return [[...done.places], done.left.map((one) => one.name), done.open];
    });

    for (const form of forms) expect(form).toEqual(forms[0]);
  });

  it('takes off what sc-171839 takes off, and ignores case and accents', () => {
    const text =
      'table 8\n[27/12/2026, 10:31] Bisi: 1. INES duarte +44 7700 900123 ines@example.com\n- Tomas Ferreira +2';

    expect(shape(text, wedding)).toEqual(['# table 8 1', 'INES duarte 1', 'Tomas Ferreira 1']);
  });

  it('finds an unknown heading by its place, never by its words', () => {
    expect(shape('Mesa 4\nAda Obi\nThe cousins:\nKemi Ade\n\nM4\nNgozi Eze', example)).toEqual([
      '# Mesa 4 0',
      'Ada Obi 1',
      '# The cousins 0',
      'Kemi Ade 1',
      '# M4 0',
      'Ngozi Eze 1',
    ]);
    expect(shape('Table 4\nMesa 5\nAda Obi: vegan', example)).toEqual([
      '# Table 4 1',
      'Mesa 5 0',
      'Ada Obi: vegan 0',
    ]);
  });

  it('refuses nothing, too many people and more than two columns', () => {
    expect(boxWrong(readList(' \n ', wedding))).toEqual({ why: 'nothing' });
    expect(boxWrong(readList(LISTS.tooMany, wedding))).toEqual({ why: 'tooMany', count: 1204 });
    expect(boxWrong(readList(LISTS.columns, wedding))).toEqual({ why: 'columns', count: 4 });
    expect(boxWrong(readList(LISTS.main, wedding))).toBeNull();
  });

  it('does not count a column heading row towards the 1,000', () => {
    const rows = (n: number) =>
      ['Name\tTable', ...Array.from({ length: n }, (_, at) => `Guest ${at}\tTable 8`)].join('\n');

    expect(boxWrong(readList(rows(1000), wedding))).toBeNull();
    expect(boxWrong(readList(rows(1001), wedding))).toEqual({ why: 'tooMany', count: 1001 });
    expect(boxWrong(readList('Uncle Segun\tMesa 4', wedding))).toBeNull();
  });

  it('does not take a first row for column names when its table comes again', () => {
    const text = 'Uncle Segun\tMesa 4\nKemi Ade\tMesa 4';

    expect(readList(text, example).header).toBeNull();
    expect(readList(LISTS.header, wedding).header).toBe('Name · Table');
  });
});

describe('the check', () => {
  const kinds = (name: string) => {
    const start = listStart(name, null);
    if (start.read == null) throw new Error(`${name} has no list read`);
    const done = checkList(start.read, start.choices, worldIn(start.ui));

    return { kinds: done.issues.map((one) => one.kind), done };
  };

  it('asks about each kind of line once', () => {
    expect(kinds('all').kinds).toEqual([
      'before',
      'nobody',
      'shared',
      'heading',
      'same',
      'twice',
      'over',
    ]);
    expect(kinds('header').kinds).toEqual(['header']);
    expect(kinds('exampleCheck').done.open).toBe(3);
  });

  it('seats 148 of the 160 on the bigger list', () => {
    const { done } = kinds('ready');

    expect(done.open).toBe(0);
    expect(done.changed).toHaveLength(148);
    expect(done.left).toHaveLength(4);
  });

  it('counts chairs as they will be after the save, so two people can change places', () => {
    const swap = check('Table 1\nNgozi Okeke\nTable 2\nIke Nwosu', wedding);

    expect(swap.open).toBe(0);
    expect(swap.changed).toHaveLength(2);
  });

  it('keeps the full table on the page once everyone fits, so it can be undone', () => {
    const full = check(LISTS.over, wedding);
    expect(full.issues).toMatchObject([{ kind: 'over', over: 2, open: true }]);
    const fixed = check(LISTS.over, wedding, {
      out: { lucia: { from: ['t9'], given: 't9' }, tomas: { from: ['t9'], given: 't9' } },
    });
    expect(fixed.issues).toMatchObject([{ kind: 'over', open: false }]);
  });

  it('puts someone moved twice, then left out, back at the table undone', () => {
    const lucia = { from: ['t9', 't1'], given: 't9' };
    const choices = {
      ...NO_CHOICES,
      out: { lucia: { from: [], given: 't9' } },
      move: { lucia: { ...lucia, to: 't10' } },
    };

    expect(undoTable(choices, 't1')).toMatchObject({
      out: {},
      move: { lucia: { from: ['t9'], given: 't9', to: 't1' } },
    });
    expect(undoTable(choices, 't9')).toEqual(NO_CHOICES);
  });

  it('counts the choices made', () => {
    expect(choicesMade(NO_CHOICES)).toBe(0);
    expect(choicesMade({ ...NO_CHOICES, header: OUT, head: { a: OUT }, twice: { b: 't4' } })).toBe(
      3,
    );
  });
});

describe('the last choice made', () => {
  const lucia = { from: ['t9'], given: 't9' };
  const off = {
    moved: { move: { lucia: { ...lucia, to: 't8' } } },
    'left out': { out: { lucia } },
  };
  const each = Object.entries(off);
  const after = (text: string, first: Partial<Choices>, ...steps: Partial<Choices>[]) => {
    const read = readList(text, wedding);
    let choices: Choices = { ...NO_CHOICES, ...first };
    for (const step of steps) choices = settled(read, wedding, choices, { ...choices, ...step });

    return { choices, done: checkList(read, choices, wedding) };
  };
  const three = 'Inês Duarte\nRui Duarte\nTomás Ferreira';
  const twoTables = `Table 9\n${three}\nLucía Ortega\n\nTable 10\nLucía Ortega`;
  const heading = `Mesa 9\n${three}\nLucía Ortega`;
  const twoLines = `Table 9\nInês Duarte\nRui Duarte\nLucy O\n\nTable 10\nLu Ortega`;
  const lucy = line(twoLines, wedding, 'Lucy O');
  const lu = line(twoLines, wedding, 'Lu Ortega');

  it.each(each)('seats someone at two tables once %s', (_, choice) => {
    const { done } = after(
      twoTables,
      { twice: { lucia: 't9' }, ...choice },
      { twice: { lucia: 't10' } },
    );

    expect(done.places.get('lucia')?.to).toBe('t10');
    expect(done.left).toEqual([]);
  });

  it.each(each)('seats everyone under a heading once one was %s', (_, choice) => {
    const { done } = after(
      heading,
      { head: { 'c:mesa 9': 't9' }, ...choice },
      { head: { 'c:mesa 9': 't10' } },
    );

    for (const pid of ['ines', 'lucia', 'tomas']) expect(done.places.get(pid)?.to).toBe('t10');
    expect(done.left).toEqual([]);
  });

  it.each(each)('seats someone %s on one line where their next line is', (_, choice) => {
    const first = { person: { [lucy]: 'lucia' }, ...choice };
    const wrong = after(twoLines, first, { person: { [lucy]: OUT } });
    expect(wrong.choices).toMatchObject({ out: {}, move: {} });
    expect(wrong.done.issues.map((one) => one.kind)).toEqual(['nobody', 'nobody']);

    const { done } = after(
      twoLines,
      first,
      { person: { [lucy]: OUT } },
      { person: { [lucy]: OUT, [lu]: 'lucia' } },
    );
    expect(done.places.get('lucia')?.to).toBe('t10');
    expect(done.left.map((one) => one.name)).toEqual(['Lucy O']);
  });

  it.each(each)('does the same when the next line is chosen first, once %s', (_, choice) => {
    const { choices, done } = after(
      twoLines,
      { person: { [lucy]: 'lucia' }, ...choice },
      { person: { [lucy]: 'lucia', [lu]: 'lucia' } },
      { person: { [lucy]: OUT, [lu]: 'lucia' } },
    );

    expect(choices).toMatchObject({ out: {}, move: {} });
    expect(done.places.get('lucia')?.to).toBe('t10');
  });

  it.each(each)('keeps someone %s when another line was theirs by mistake', (_, choice) => {
    const { choices } = after(
      twoLines,
      { person: { [lucy]: 'lucia' }, ...choice },
      { person: { [lucy]: 'lucia', [lu]: 'lucia' } },
      { person: { [lucy]: 'lucia', [lu]: OUT } },
    );

    expect(choices).toMatchObject(choice);
  });

  it.each(each)('keeps someone %s at the table picked once their other line goes', (_, choice) => {
    const picked = {
      person: { [lucy]: 'lucia', [lu]: 'lucia' },
      twice: { lucia: 't9' },
      ...choice,
    };
    const kept = after(twoLines, picked, { person: { [lucy]: 'lucia', [lu]: OUT } });
    expect(kept.choices).toMatchObject({ twice: {}, ...choice });
    expect(kept.done.places.get('lucia')?.to).not.toBe('t9');

    const gone = after(twoLines, picked, { person: { [lucy]: OUT, [lu]: 'lucia' } });
    expect(gone.choices).toMatchObject({ out: {}, move: {} });
    expect(gone.done.places.get('lucia')?.to).toBe('t10');
  });

  it.each(['t9', OUT])('asks again when a line comes back to someone put at %s', (pick) => {
    const both = { [lucy]: 'lucia', [lu]: 'lucia' };
    const { done } = after(
      twoLines,
      { person: both, twice: { lucia: pick } },
      { person: { [lucy]: 'lucia' } },
      { person: both },
    );

    expect(done.issues).toMatchObject([
      { kind: 'nobody' },
      { kind: 'twice', open: true },
      { kind: 'nobody' },
    ]);
  });

  describe('for a companion', () => {
    const rui = wedding.people.find((one) => one.name === 'Rui Duarte')?.id ?? '';
    const text = 'Mesa 9\nInês Duarte\nR D';
    const rd = line(text, wedding, 'R D');
    const first = {
      head: { 'c:mesa 9': 't9' },
      move: { [rui]: { from: ['t9'], given: 'with t9', to: 't8' } },
    };

    it('brings them along with their guest', () => {
      const { done } = after(text, first, { head: { 'c:mesa 9': 't10' } });
      expect(done.places.get(rui)).toEqual({ to: 't10', follows: 'ines' });
    });

    it('seats them at the table of a line chosen for them', () => {
      const { done } = after(text, first, { person: { [rd]: rui } });
      expect(done.places.get(rui)).toEqual({ to: 't9', follows: null });
    });
  });

  it('leaves a move alone when another heading gives that person their table', () => {
    const text = 'Table 9\nLucía Ortega\n\nMesa 10\nLucía Ortega\nTomás Ferreira';
    const { done } = after(text, off.moved, { head: { 'c:mesa 10': OUT } });

    expect(done.places.get('lucia')?.to).toBe('t8');
  });
});
