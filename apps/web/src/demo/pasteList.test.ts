import { describe, expect, it } from 'vitest';

import {
  CHECKS,
  NIGERIA,
  ON_GUESTS,
  type Org,
  PASTE_ON_LIST,
  TWO_NUMBERS,
  WORKED,
  decidePart,
  doneLine,
  issuesOf,
  likePaste,
  likePasteOffer,
  longList,
  needsLook,
  pasteImport,
  pastePeople,
  pasteRows,
  readLines,
  refusePasteGone,
  shownPaste,
  undoPasteBulk,
  withCode,
  workedApplied,
} from './pasteList.ts';
import { ON_LIST_UPDATES, summaryOf } from './guestImport.ts';

const BRITAIN: Org = { country: 'the United Kingdom', code: '+44', digits: 10, groups: [4, 6] };

describe('a pasted list, read line by line (sc-171839’s rules, as sc-171854’s demo has them)', () => {
  it('reads the worked example as seven rows, in line order, joining Uncle Segun’s number', () => {
    const rows = readLines(WORKED);

    expect(rows.map((row) => [row.row, row.name, row.numbers, row.email, row.companions])).toEqual([
      [1, 'Good morning, here is our side 🙏🏾', [], null, 0],
      [2, 'Chief Mrs Adaeze Okonkwo', ['0803 123 4567'], null, 0],
      [3, 'Dr & Mrs Bello', ['+44 7911 123456'], null, 0],
      [4, 'Tunde Ade', [], null, 2],
      [5, 'Funmi Bakare', [], 'funmi.bakare@example.com', 0],
      [6, null, ['0812 345 6789'], null, 0],
      [7, 'Uncle Segun', ['08099887766'], null, 0],
    ]);
    expect(rows[6]?.lines).toEqual(['• Uncle Segun', '08099887766']);
  });

  it('takes off a WhatsApp header, and leaves out a line with nothing to read', () => {
    const rows = readLines(
      '[14/12/2026, 12:41:03] Mama Ada: Ngozi Eze 0803 555 1212\n-----\n🙏🏾🙏🏾\n',
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe('Ngozi Eze');
  });

  it('keeps a +N over 10 in the name, as the family wrote it', () => {
    expect(readLines('Ade and family + 12')[0]?.name).toBe('Ade and family + 12');
  });

  it('never joins a marked line, and never joins a row that already has a number', () => {
    expect(readLines('Uncle Segun 0803 123 4567\n0805 123 4567')).toHaveLength(2);
    expect(readLines('Uncle Segun\n- 0805 123 4567')).toHaveLength(2);
  });
});

describe('what a pasted row needs, with the organisation’s code', () => {
  it('opens the worked example with 3 of 7 rows to look at, the code offered the organisation’s', () => {
    const rows = pasteRows(WORKED, NIGERIA);

    expect(rows.filter((row) => needsLook(row, {})).map((row) => row.row)).toEqual([2, 6, 7]);
    expect(rows[1]?.issues[0]?.fixes.map((fix) => fix.label)).toEqual(['Add +234', 'Leave empty']);
    expect(rows[5]?.issues.map((issue) => issue.kind)).toEqual(['noName', 'noCode']);
    expect(rows[2]?.phone).toBe('+44 7911 123456');
  });

  it('says a number with no code that +234 cannot save is invalid for Nigeria (sc-181257)', () => {
    const issue = pasteRows('Ada 0803 111', NIGERIA)[0]?.issues.find(
      (one) => one.kind === 'noCode',
    );

    expect(issue?.sentence).toBe(
      'This number has no country code and is invalid for Nigeria (+234).',
    );
  });

  it('names row 6, with no name and no email, by its number as pasted', () => {
    const name = pasteRows(WORKED, NIGERIA)[5]?.issues[0];

    expect(name?.fixes.map((fix) => [fix.label, fix.done])).toEqual([
      ['Use the phone as the name for now', 'Named “0812 345 6789” for now'],
    ]);
  });

  it('offers Add +44 in a British organisation, though the list’s only coded number is +44 anyway', () => {
    expect(withCode('07911 123456', BRITAIN)).toBe('+44 7911 123456');
    expect(withCode('0803 123 4567', BRITAIN)).toBe('+44 8031 234567');
  });

  it('offers no Add for a number that isn’t valid with the code', () => {
    const rows = pasteRows('Ada Obi 0803 123 45', NIGERIA);

    expect(rows[0]?.issues[0]?.fixes.map((fix) => fix.label)).toEqual(['Leave empty']);
  });

  it('makes a line with two numbers one row, with a Use for each, the code added', () => {
    const bisi = pasteRows(TWO_NUMBERS, NIGERIA)[7];

    expect(bisi?.name).toBe('Aunty Bisi');
    expect(bisi?.issues[0]?.sentence).toMatch(/has 2 phone numbers/u);
    expect(bisi?.issues[0]?.fixes.map((fix) => fix.label)).toEqual([
      'Use +234 803 111 2222',
      'Use +234 705 333 4444',
    ]);
  });
});

describe('Fix rows on a paste', () => {
  const rows = pasteRows(WORKED, NIGERIA);

  it('offers Apply to 2 similar rows after Add +234 on row 2', () => {
    const decided = decidePart({}, 2, 'phone', 'code');
    const two = rows[1];

    expect(likePaste(rows, decided, 2)).toEqual([6, 7]);
    expect(two == null ? null : likePasteOffer(rows, two, decided, {})).toEqual({
      kind: 'apply',
      count: 2,
    });
  });

  it('settles rows 6 and 7’s numbers with the press, and row 6 still needs its name', () => {
    const { decisions, bulks } = workedApplied(rows);

    expect(rows.filter((row) => needsLook(row, decisions)).map((row) => row.row)).toEqual([6]);
    expect(shownPaste(rows, decisions, 'decided').map((row) => row.row)).toEqual([2, 7]);
    expect(undoPasteBulk(decisions, bulks, 2).back).toEqual([6, 7]);
  });

  it('counts for Create: fine rows created, a dropped row dropped, an open row still to decide', () => {
    const { decisions } = workedApplied(rows);
    const { on, decisions: counted } = pasteImport(rows, decidePart(decisions, 1, 'row', 'drop'));

    expect(summaryOf(on, counted)).toMatchObject({ created: 5, dropped: 1, open: 1 });
  });

  it('reads 5,214 lines as 5,214 rows', () => {
    expect(readLines(longList(5214))).toHaveLength(5214);
  });
});

describe('the rows a paste must not let through (sc-171854, review of PR #6919)', () => {
  const rows = pasteRows(CHECKS, NIGERIA);
  const at = (number: number) => {
    const found = rows.find((row) => row.row === number);
    if (found == null) throw new Error(`No row ${number}`);
    return found;
  };
  const kinds = (number: number) => at(number).issues.map((issue) => issue.kind);
  const sentence = (number: number, kind: string) =>
    at(number).issues.find((issue) => issue.kind === kind)?.sentence;

  it('makes an address that isn’t one a row to fix, and takes a trailing comma off one that is', () => {
    expect(kinds(1)).toEqual(['email']);
    expect(sentence(1, 'email')).toBe('“ada@nodot” isn’t an email address.');
    expect(at(2).email).toBe('kemi.ade@mail.com');
    expect(pasteRows('Ada ada@x.com, 0803 111 2222', NIGERIA)[0]?.email).toBe('ada@x.com');
  });

  it('asks Twice in the list for the same person pasted twice, by email or by mobile', () => {
    expect(kinds(3)).toEqual(['twice']);
    expect(sentence(3, 'twice')).toBe('Row 3 is the same person as row 2: the same email.');
    const byMobile = pasteRows('Bayo +234 803 111 2222\nBayo O 0803 111 2222', NIGERIA);
    expect(byMobile[1]?.issues.map((issue) => issue.sentence)).toContain(
      'Row 2 is the same person as row 1: the same mobile number.',
    );
  });

  it('checks a number written with its code against its own country', () => {
    expect(kinds(4)).toEqual(['phoneLength']);
    expect(sentence(4, 'phoneLength')).toBe('This number is too short for the UK.');
    expect(pasteRows('Claire +44 77009', NIGERIA)[0]?.issues[0]?.sentence).toBe(
      'This number is too short for the UK.',
    );
    expect(pasteRows('Dr & Mrs Bello +44 7911 123456', NIGERIA)[0]?.issues).toEqual([]);
  });

  it('names the US and the Netherlands with “the”, as sc-181268 asks', () => {
    expect(at(8).name).toBe('Mark Lee');
    expect(sentence(8, 'phoneLength')).toBe('This number is too short for the US.');
    expect(at(9).name).toBe('Sanne de Vries');
    expect(sentence(9, 'phoneLength')).toBe('This number is too short for the Netherlands.');
    expect(pasteRows('Mark +1 202 555 0123 4567', NIGERIA)[0]?.issues[0]?.sentence).toBe(
      'This number is too long for the US.',
    );
  });

  it('carries a joined line’s companions into its row', () => {
    expect(at(5).name).toBe('Tunde Ade');
    expect(at(5).companions).toBe(2);
    expect(at(5).lines).toEqual(['Tunde Ade', '+234 803 123 4567 +2']);
    expect(readLines('Tunde Ade\n0803 123 4567 +2')[0]?.companions).toBe(2);
  });

  it('offers the phone as the name where the email can’t be used', () => {
    const name = at(6).issues.find((issue) => issue.kind === 'noName');
    expect(name?.fixes.map((fix) => fix.key)).toEqual(['usePhone']);
    expect(kinds(6)).toEqual(['noName', 'noCode', 'email']);
  });

  it('names a nameless line with two numbers by the number chosen', () => {
    const row = at(7);
    const name = row.issues.find((issue) => issue.kind === 'noName');
    const fix = name?.fixes[0];
    if (name == null || fix == null) throw new Error('No name fix');
    const second = decidePart(decidePart({}, 7, 'name', 'usePhone'), 7, 'phone', 'use1');

    expect(doneLine(row, name, fix, {})).toBe('Named “0803 444 5555” for now');
    expect(doneLine(row, name, fix, second)).toBe('Named “0705 666 7777” for now');
  });
});

describe('the people a pasted Create adds (sc-3930’s refusal)', () => {
  it('counts each created row and its own companions: 5 rows and Tunde Ade’s 2', () => {
    const rows = pasteRows(WORKED, NIGERIA);
    const { decisions } = workedApplied(rows);

    expect(pastePeople(rows, decidePart(decisions, 1, 'row', 'drop'))).toBe(7);
  });
});

describe('a row pasted twice, once the first is dropped (sc-171854, review of PR #6919)', () => {
  const rows = pasteRows('Kemi kemi@x.com\nKemi Ade kemi@x.com', NIGERIA);
  const later = rows[1];
  if (later == null) throw new Error('No row 2');
  const kept = (decisions: Record<string, string>) => pasteImport(rows, decisions).decisions;

  it('drops the question, and the later row stands alone, when Keep one came first', () => {
    const decisions = decidePart(decidePart({}, 2, 'twice', 'one:1'), 1, 'row', 'drop');

    expect(issuesOf(later, decisions)).toEqual([]);
    expect(kept(decisions)).toEqual({ 1: 'drop' });
    expect(pastePeople(rows, decisions)).toBe(1);
  });

  it('does the same when the drop came first', () => {
    const decisions = decidePart({}, 1, 'row', 'drop');

    expect(needsLook(later, decisions)).toBe(false);
    expect(pastePeople(rows, decisions)).toBe(1);
  });

  it('asks about the first row still in the list, when three rows are one person', () => {
    const three = pasteRows('Kemi kemi@x.com\nKemi A kemi@x.com\nKemi Ade kemi@x.com', NIGERIA);
    const third = three[2];
    if (third == null) throw new Error('No row 3');

    expect(issuesOf(third, decidePart({}, 1, 'row', 'drop'))[0]?.sentence).toBe(
      'Row 3 is the same person as row 2: the same email.',
    );
  });

  it('keeps the larger companions count when two rows are kept as one', () => {
    const plus = pasteRows('Ada ada@x.com\nAda ada@x.com +2', NIGERIA);

    expect(pastePeople(plus, decidePart({}, 2, 'twice', 'one:1'))).toBe(3);
  });

  it('holds Keep one only for the row it was given for, and asks again when that row is dropped', () => {
    const three = pasteRows(
      'Kemi kemi@x.com\nBola Ade bola@x.com +234 803 111 2222\nKemi Ade kemi@x.com +234 803 111 2222',
      NIGERIA,
    );
    const third = three[2];
    if (third == null) throw new Error('No row 3');
    const keptThenDropped = decidePart(decidePart({}, 3, 'twice', 'one:1'), 1, 'row', 'drop');

    expect(needsLook(third, keptThenDropped)).toBe(true);
    expect(issuesOf(third, keptThenDropped)[0]?.sentence).toBe(
      'Row 3 is the same person as row 2: the same mobile number.',
    );
    expect(pasteImport(three, keptThenDropped).decisions).toEqual({ 1: 'drop' });
    expect(pastePeople(three, decidePart(keptThenDropped, 3, 'row', 'drop'))).toBe(1);

    const undone = decidePart({}, 3, 'twice', 'one:1');
    expect(pasteImport(three, undone).decisions).toEqual({ 3: 'merged' });
    expect(pastePeople(three, undone)).toBe(2);
  });
});

describe('a pasted line read email first (sc-171854, review of PR #6919)', () => {
  it('keeps an address made from a phone number whole, and finds no number in it', () => {
    const [row] = readLines('Ada 08031234567@mail.com');

    expect([row?.name, row?.numbers, row?.email]).toEqual(['Ada', [], '08031234567@mail.com']);
  });

  it.each([
    ['Ada ada@x.com,08031112222', 'Ada', ['08031112222'], 'ada@x.com'],
    ['Ada 0803 111 2222,ada@x.com', 'Ada', ['0803 111 2222'], 'ada@x.com'],
    ['Ada,08031112222,ada@x.com', 'Ada', ['08031112222'], 'ada@x.com'],
    ['Ada;ada@x.com;08031112222', 'Ada', ['08031112222'], 'ada@x.com'],
    ['Ada <ada@x.com>/08031112222', 'Ada', ['08031112222'], 'ada@x.com'],
  ])('a separator ends the address in "%s"', (text, name, numbers, email) => {
    const [row] = readLines(text);

    expect([row?.name, row?.numbers, row?.email]).toEqual([name, numbers, email]);
  });
});

describe('a stray mark at the end of a name (sc-171839, #173874)', () => {
  it.each([
    ['Ada (ada@x.com).', 'Ada'],
    ['Ada 0803 111 2222.', 'Ada'],
    ['Ada Obi Jr. 0803 111 2222', 'Ada Obi Jr.'],
    ['Ada Obi Jr. (ada@x.com)!!?', 'Ada Obi Jr.'],
    ['Ada 0803 111 2222 -.', 'Ada'],
    ['Ada (ada@x.com),.', 'Ada'],
  ])('reads "%s" as %s', (text, name) => {
    expect(readLines(text)[0]?.name).toBe(name);
  });
});

describe('a line with no number or email (sc-210740)', () => {
  it.each([
    ['Waiters:', 'Waiters:', 0],
    ['  Tunde   Ade -  ', 'Tunde Ade -', 0],
    ['• Tunde Ade, + 2', 'Tunde Ade,', 2],
    ['Waiters: 0803 111 2222', 'Waiters', 0],
  ])('reads "%s" as %s', (text, name, companions) => {
    const [row] = readLines(text);

    expect([row?.name, row?.companions]).toEqual([name, companions]);
  });
});

describe('Twice in the list by mobile, on a row with two numbers (sc-171854, review of PR #6919)', () => {
  const rows = pasteRows('Ada +234 803 111 2222\nBola 0803 111 2222 / 0705 333 4444', NIGERIA);
  const bola = rows[1];
  if (bola == null) throw new Error('No row 2');
  const kinds = (decisions: Record<string, string>) =>
    issuesOf(bola, decisions).map((issue) => issue.kind);

  it('asks once the number chosen is the earlier row’s, and not before', () => {
    expect(kinds({})).toEqual(['numbers']);
    expect(kinds(decidePart({}, 2, 'phone', 'use1'))).toEqual(['numbers']);
    const chosen = decidePart({}, 2, 'phone', 'use0');
    expect(kinds(chosen)).toEqual(['numbers', 'twice']);
    expect(issuesOf(bola, chosen)[1]?.sentence).toBe(
      'Row 2 is the same person as row 1: the same mobile number.',
    );
    expect(pastePeople(rows, decidePart(chosen, 2, 'twice', 'one:1'))).toBe(1);
  });

  it('does not ask once the phone is left empty', () => {
    const plain = pasteRows('Ada 0803 111 2222\nAda O 0803 111 2222', NIGERIA);
    const later = plain[1];
    if (later == null) throw new Error('No row 2');

    expect(issuesOf(later, {}).map((issue) => issue.kind)).toEqual(['noCode', 'twice']);
    expect(issuesOf(later, decidePart({}, 2, 'phone', 'empty')).map((issue) => issue.kind)).toEqual(
      ['noCode'],
    );
  });
});

describe('a full-size paste, read in time (sc-171854, review of PR #6919)', () => {
  const lines = (line: (at: number) => string) =>
    Array.from({ length: 5_000 }, (_, at) => line(at)).join('\n');

  it('reads 5,000 rows that are all one person inside the AC’s 3 s, each asked about row 1', () => {
    const started = performance.now();
    const rows = pasteRows(
      lines(() => 'Ada abc 0803 000 0001'),
      NIGERIA,
    );

    expect(performance.now() - started).toBeLessThan(3_000);
    expect(rows[4_999]?.issues.find((issue) => issue.kind === 'twice')?.sentence).toBe(
      'Row 5,000 is the same person as row 1: the same mobile number.',
    );
  });

  it('reads 5,000 different people inside the AC’s 3 s, none of them twice', () => {
    const started = performance.now();
    const rows = pasteRows(
      lines((at) => `Guest ${at} guest${at}@mail.com`),
      NIGERIA,
    );

    expect(performance.now() - started).toBeLessThan(3_000);
    expect(rows.some((row) => row.issues.some((issue) => issue.kind === 'twice'))).toBe(false);
  });
});

describe('a paste meets guests already on the list (sc-171854, review of PR #6987)', () => {
  const onList = (text: string, decisions: Record<string, string>) => {
    const row = pasteRows(text, NIGERIA, ON_GUESTS)[0];
    return row == null
      ? undefined
      : issuesOf(row, decisions).find((issue) => issue.part === 'onList')?.sentence;
  };

  it('asks about a line of two numbers only once the matching one is chosen', () => {
    const line = 'Ada 0802 555 0101 / 0705 333 4444';

    expect(onList(line, {})).toBeUndefined();
    expect(onList(line, { '1:phone': 'use1' })).toBeUndefined();
    expect(onList(line, { '1:phone': 'use0' })).toBe(
      'Emeka Obi is already on the list, with the same mobile number.',
    );
  });

  it('asks nothing about a number left empty', () => {
    const line = 'Emeka Obi 0802 555 0101';

    expect(onList(line, {})).toBe('Emeka Obi is already on the list, with the same mobile number.');
    expect(onList(line, { '1:phone': 'empty' })).toBeUndefined();
  });

  it('adds nobody for a row skipped or updated: Bola alone', () => {
    const rows = pasteRows(PASTE_ON_LIST, NIGERIA, ON_GUESTS);

    expect(pastePeople(rows, ON_LIST_UPDATES)).toBe(1);
  });

  it('names the guest on the list once their update is refused', () => {
    const rows = pasteRows(PASTE_ON_LIST, NIGERIA, ON_GUESTS);
    const refused = refusePasteGone(rows, { '2:onList': 'update' });
    const row = refused?.rows.find((one) => one.row === 2);

    expect(row == null ? undefined : issuesOf(row, refused?.decisions ?? {})[0]?.sentence).toMatch(
      /^Ngozi Eze /u,
    );
  });
});
