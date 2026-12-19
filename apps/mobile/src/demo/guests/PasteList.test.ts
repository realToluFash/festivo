import { parsePastedGuestList } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { rowToFix } from './GuestsModel.ts';
import { WORKED, hasRows, longList, pastedRows, readLines } from './PasteList.ts';

describe('a pasted guest list (sc-171839)', () => {
  it('reads the worked example as its seven rows', () => {
    const { rows, over } = pastedRows(WORKED);

    expect(over).toBeNull();
    expect(rows.map((row) => [row.name, row.saved, row.email, row.places])).toEqual([
      ['Good morning, here is our side 🙏🏾', null, '', 0],
      ['Chief Mrs Adaeze Okonkwo', '+234 803 123 4567', '', 0],
      ['Dr & Mrs Bello', '+44 7911 123456', '', 0],
      ['Tunde Ade', null, '', 2],
      ['Funmi Bakare', null, 'funmi.bakare@example.com', 0],
      ['', '+234 812 345 6789', '', 0],
      ['Uncle Segun', '+234 809 988 7766', '', 0],
    ]);
    expect(rows.map(rowToFix)).toEqual([false, false, false, false, false, true, false]);
  });

  it('removes a WhatsApp header in either form', () => {
    expect(readLines('[14/12/2026, 12:41:03] Mama Ada: Bisi Cole +234 803 123 4567')[0]?.name).toBe(
      'Bisi Cole',
    );
    expect(readLines('[12/14, 12:41 PM] Mama Ada: Bisi Cole')[0]?.name).toBe('Bisi Cole');
  });

  it('keeps a long run of digits that is not a number, as written, to fix', () => {
    const [row] = pastedRows('Ada Obi +234 803 12 34 5').rows;

    expect(row?.number).toBe('+234 803 12 34 5');
    expect(row?.unreadable).toBe(true);
    expect(row != null && rowToFix(row)).toBe(true);
  });

  it('offers each number on a line that holds two', () => {
    const [row] = pastedRows('Aunty Bisi +234 803 111 2222 / +234 705 333 4444').rows;

    expect(row?.name).toBe('Aunty Bisi');
    expect(row?.numbers).toEqual(['+234 803 111 2222', '+234 705 333 4444']);
  });

  it('leaves a companion count past 10, or not at the end, in the name', () => {
    expect(readLines('Tunde Ade +12')[0]).toMatchObject({ name: 'Tunde Ade +12', companions: 0 });
    expect(readLines('Tunde +2 Ade')[0]).toMatchObject({ name: 'Tunde +2 Ade', companions: 0 });
  });

  it('never splits or re-cases a name', () => {
    expect(readLines('Sr. y Sra. Pérez\nM. et Mme Martin').map((row) => row.name)).toEqual([
      'Sr. y Sra. Pérez',
      'M. et Mme Martin',
    ]);
  });

  it('reads an email without the punctuation stuck to it', () => {
    expect(readLines('Ada ada@x.com, +234 803 111 2222')[0]).toMatchObject({
      name: 'Ada',
      email: 'ada@x.com',
      numbers: ['+2348031112222'],
    });
    expect(readLines('Ada Obi <ada@x.com>')[0]).toMatchObject({
      name: 'Ada Obi',
      email: 'ada@x.com',
    });
    expect(readLines('Ada Obi ada@x.com.')[0]?.email).toBe('ada@x.com');
  });

  it('takes a semicolon off the name', () => {
    expect(readLines('Ada; +234 803 111 2222')[0]).toMatchObject({
      name: 'Ada',
      numbers: ['+2348031112222'],
    });
  });

  it('leaves no empty brackets in the name once the number is read', () => {
    expect(parsePastedGuestList('Ada (0803 123 4567)', 'NG')[0]).toMatchObject({
      name: 'Ada',
      numbers: ['+2348031234567'],
    });
  });

  it('finds nothing to paste in spaces, emoji or a rule', () => {
    expect(hasRows('  \n\n')).toBe(false);
    expect(hasRows('🙏🏾🙏🏾\n-----')).toBe(false);
  });

  it('keeps the first 250, and names the last one kept', () => {
    const { rows, over } = pastedRows(longList(312));

    expect(rows).toHaveLength(250);
    expect(over).toEqual({ last: 'Guest 250' });
  });
});
