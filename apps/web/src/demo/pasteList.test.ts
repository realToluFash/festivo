import { describe, expect, it } from 'vitest';

import {
  NIGERIA,
  type Org,
  TWO_NUMBERS,
  WORKED,
  decidePart,
  likePaste,
  likePasteOffer,
  longList,
  needsLook,
  pasteImport,
  pasteRows,
  readLines,
  shownPaste,
  undoPasteBulk,
  withCode,
  workedApplied,
} from './pasteList.ts';
import { summaryOf } from './guestImport.ts';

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
    expect(bisi?.issues[0]?.sentence).toMatch(/holds 2 numbers/u);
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
