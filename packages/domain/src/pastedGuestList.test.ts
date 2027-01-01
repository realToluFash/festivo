import { describe, expect, it } from 'vitest';

import { rowProblems, savedAs } from './contactsReview.ts';
import {
  parsePastedGuestList,
  pastedGuestReview,
  readPastedGuestRows,
  withoutHeader,
  withoutLineStart,
} from './pastedGuestList.ts';

describe('pasted guest lists', () => {
  it('reads a short international number separately for web import review', () => {
    expect(readPastedGuestRows('Emeka +33 6 12', 'NG')).toMatchObject([
      { name: 'Emeka', numbers: ['+33 6 12'], companions: 0 },
    ]);
  });

  it('keeps a compact short plus token in the name and still reads companions', () => {
    expect(readPastedGuestRows('Ne +12345\nMo +2', 'US')).toMatchObject([
      { name: 'Ne +12345', numbers: [], companions: 0 },
      { name: 'Mo', numbers: [], companions: 2 },
    ]);
  });

  it('keeps an overlong international number intact when its suffix is valid locally', () => {
    expect(readPastedGuestRows('Ada +44 7700 900123 4567', 'GB')).toMatchObject([
      { name: 'Ada', numbers: ['+44 7700 900123 4567'] },
    ]);
    expect(readPastedGuestRows('Ada +44 7700 900123 07911 123456', 'GB')).toMatchObject([
      { name: 'Ada', numbers: ['+44 7700 900123', '07911 123456'] },
    ]);
  });

  it('keeps a valid local number with a trunk prefix after a short international fragment', () => {
    expect(readPastedGuestRows('Ada +44 20 07911 123456', 'GB')).toMatchObject([
      { name: 'Ada +44 20', numbers: ['07911 123456'] },
    ]);
  });

  it('keeps a short international number in the name for mobile import review', () => {
    expect(parsePastedGuestList('Emeka +33 6 12', 'NG')).toEqual([
      { name: 'Emeka +33 6 12', numbers: [], email: null, companions: 0 },
    ]);
  });

  it('keeps the worked example in order and joins only the unmarked number', () => {
    const text = [
      'Good morning, here is our side 🙏🏾',
      '1. Chief Mrs Adaeze Okonkwo 0803 123 4567',
      '2. Dr & Mrs Bello +44 7911 123456',
      '3. Tunde Ade + 2',
      '4) Funmi Bakare - funmi.bakare@example.com',
      '5. 0812 345 6789',
      '• Uncle Segun',
      '08099887766',
    ].join('\n');

    const { rows } = pastedGuestReview(text, 'NG');
    expect(rows.map((row) => [row.name, savedAs(row), row.email, row.places])).toEqual([
      ['Good morning, here is our side 🙏🏾', null, '', 0],
      ['Chief Mrs Adaeze Okonkwo', '+234 803 123 4567', '', 0],
      ['Dr & Mrs Bello', '+44 7911 123456', '', 0],
      ['Tunde Ade', null, '', 2],
      ['Funmi Bakare', null, 'funmi.bakare@example.com', 0],
      ['', '+234 812 345 6789', '', 0],
      ['Uncle Segun', '+234 809 988 7766', '', 0],
    ]);
    expect(rowProblems(rows[5]!, rows, []).name).toBe('blank');
  });

  it('reads copied headers, multiple numbers and email punctuation without changing names', () => {
    const rows = parsePastedGuestList(
      '[14/12/2026, 12:41:03] Mama Ada: 1. Table 5 0803 123 4567 / 0044 7911 123456\n' +
        '[12/14, 12:41 PM] Mama Ada: Sr. y Sra. Pérez <Ada@x.com>\n' +
        'Ada ada@x.com, 0803 111 2222\n' +
        'M. et Mme Martin +11\nBride’s side:\n-----\n🙏🏾\n@@',
      'NG',
    );

    expect(rows.map(({ name, email, numbers }) => [name, email, numbers])).toEqual([
      ['Table 5', null, ['+2348031234567', '+447911123456']],
      ['Sr. y Sra. Pérez', 'Ada@x.com', []],
      ['Ada', 'ada@x.com', ['+2348031112222']],
      ['M. et Mme Martin +11', null, []],
      ['Bride’s side:', null, []],
    ]);
    expect(parsePastedGuestList('Ada 07911 123456', 'GB')[0]?.numbers).toEqual(['+447911123456']);
    expect(parsePastedGuestList('Ada (0803 123 4567)', 'NG')[0]?.numbers).toEqual([
      '+2348031234567',
    ]);
  });

  it.each([
    '6/12/2027, 14:02:03 - Auntie: 1. Ada Obi +447911123456',
    '  6/12/2027, 9:02:03 - Auntie: 1. Ada Obi +447911123456',
    '31/1/2027, 0:00 - Auntie: Ada Obi +447911123456',
    '1/31/2027, 23:59 - +44 7700 900123:   1. Ada Obi +447911123456',
  ])('reads the message after an unbracketed header: %s', (line) => {
    const ada = { name: 'Ada Obi', numbers: ['+447911123456'], email: null, companions: 0 };

    expect(parsePastedGuestList(line, 'GB')).toEqual([ada]);
    expect(readPastedGuestRows(line, 'GB')).toEqual([{ ...ada, row: 1, lines: [line] }]);
  });

  it('gives no row for an unbracketed header with only spaces after it', () => {
    expect(parsePastedGuestList('12/06/2027, 14:02 - Auntie: ', 'GB')).toEqual([]);
    expect(
      parsePastedGuestList('12/06/2027, 14:02 - Auntie:   \nAda Obi', 'GB').map(({ name }) => name),
    ).toEqual(['Ada Obi']);
  });

  it.each([
    '12/06/2027, 14:02 - Table 4',
    '12/06/2027, 14:02 - : Table 4',
    '12/06/2027, 14:02 -  : Table 4',
    '12/06/2027, 14:02 - Auntie:Table 4',
    '12/06/2027, 14:02 - Auntie:Table 4: Ada Obi',
    '12/06/2027, 14:02- Auntie: Table 4',
    '12/06/2027, 14:02 -Auntie: Table 4',
    '12/06/2027 14:02 - Auntie: Table 4',
    '12/06/27, 14:02 - Auntie: Table 4',
    '12/06/2027, 24:02 - Auntie: Table 4',
    '12/06/2027, 14:60 - Auntie: Table 4',
    '12/06/2027, 14:02:60 - Auntie: Table 4',
    'Ada from 12/06/2027, 14:02 - Auntie: Table 4',
  ])('leaves a line without a complete unbracketed header as it is: %s', (line) => {
    expect(withoutHeader(line)).toBe(line);
    expect(withoutLineStart(line)).toBe(line);
  });

  it('leaves every colon after the sender in the message', () => {
    expect(withoutHeader('12/06/2027, 14:02 - Auntie: Table 4: Ada: Obi')).toBe(
      'Table 4: Ada: Obi',
    );
  });

  it('offers both numbers when a space separates two grouped phone numbers', () => {
    const { rows } = pastedGuestReview('Ada 0803 123 4567 0805 765 4321', 'NG');

    expect(rows[0]?.name).toBe('Ada');
    expect(savedAs(rows[0]!)).toBe('+234 803 123 4567');
    expect(rows[0]?.numbers.map(({ number }) => number)).toEqual([
      '+2348031234567',
      '+2348057654321',
    ]);
  });

  it('keeps a plus count before a phone number in the name', () => {
    expect(parsePastedGuestList('Ada +2 0803 123 4567\nAda 0803 123 4567 +2', 'NG')).toEqual([
      { name: 'Ada +2', numbers: ['+2348031234567'], email: null, companions: 0 },
      { name: 'Ada', numbers: ['+2348031234567'], email: null, companions: 2 },
    ]);
  });

  it.each([
    ['Ada (ada@x.com).', 'Ada'],
    ['Ada 0803 111 2222.', 'Ada'],
    ['Ada - <ada@x.com>!', 'Ada'],
    ['Ada Obi Jr. 0803 111 2222', 'Ada Obi Jr.'],
    ['Ada Obi Jr. (ada@x.com)!!?', 'Ada Obi Jr.'],
    ['Ada [ada@x.com]!? +2', 'Ada'],
    ['Ada !?', 'Ada !?'],
  ])('reads the name from %s as %s', (line, name) => {
    expect(pastedGuestReview(line, 'NG').rows[0]?.name).toBe(name);
  });

  it('preserves unreadable contact details and points to the last row kept', () => {
    const { rows } = pastedGuestReview(
      'Ade and family - 123-45-67\nada@invalid!\nsecond@x.com',
      'NG',
    );
    expect(rows[0]).toMatchObject({
      name: 'Ade and family',
      number: '123-45-67',
      email: 'ada@invalid',
    });
    expect(rowProblems(rows[0]!, rows, [])).toMatchObject({ number: true, email: true });
    expect(rows[1]).toMatchObject({ name: '', email: 'second@x.com' });

    const names = Array.from({ length: 251 }, (_, index) => `${index + 1}. Guest ${index + 1}`);
    expect(pastedGuestReview(names.join('\n'), 'NG')).toMatchObject({ lastKept: 'Guest 250' });
    expect(pastedGuestReview(names.join('\n'), 'NG').rows).toHaveLength(250);
  });
});
