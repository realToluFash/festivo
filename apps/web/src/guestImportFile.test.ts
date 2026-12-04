import { analyse, columnsOf } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { decodeText, parseDelimited, readText, sheetOf } from './guestImportFile.ts';

const CSV =
  'Name,Email,Plus ones\r\nAdaeze Okafor,ada@mail.com,1\r\n"Ruiz, Tomás","tomas@mail.com",0\r\n';

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes.set(littleEndian ? [0xff, 0xfe] : [0xfe, 0xff]);
  const view = new DataView(bytes.buffer);
  for (let at = 0; at < text.length; at += 1)
    view.setUint16(2 + at * 2, text.charCodeAt(at), littleEndian);

  return bytes;
}

function rowsOf(name: string, bytes: Uint8Array) {
  const read = readText(name, bytes);
  if (read.kind !== 'read') throw new Error(`refused: ${read.why}`);

  return read.sheets[0]?.sheet;
}

describe('readText: each encoding', () => {
  it.each([
    ['UTF-8', new TextEncoder().encode(CSV)],
    ['UTF-8 with its mark', new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(CSV)])],
    ['UTF-16 little-endian', utf16(CSV, true)],
    ['UTF-16 big-endian', utf16(CSV, false)],
  ])('reads %s', (_, bytes) => {
    expect(rowsOf('Guests.csv', bytes)).toEqual({
      headings: ['Name', 'Email', 'Plus ones'],
      rows: [
        { row: 2, cells: ['Adaeze Okafor', 'ada@mail.com', '1'] },
        { row: 3, cells: ['Ruiz, Tomás', 'tomas@mail.com', '0'] },
      ],
    });
  });

  it('refuses text in an encoding it can’t read, such as Windows-1252, asking for CSV UTF-8', () => {
    expect(
      readText(
        'Guests.csv',
        new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x54, 0x6f, 0x6d, 0xe1, 0x73]),
      ),
    ).toEqual({
      kind: 'refused',
      why: 'encoding',
    });
    expect(decodeText(new Uint8Array([0xe1]))).toBeNull();
  });

  it('refuses a file that is not text as unreadable', () => {
    expect(readText('Guests.csv', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toEqual({
      kind: 'refused',
      why: 'unreadable',
    });
  });
});

describe('parseDelimited', () => {
  it('keeps quoted delimiters, line breaks and doubled quotes inside one cell', () => {
    expect(parseDelimited('a,"b, ""c""\nd"\n', ',')).toEqual([['a', 'b, "c"\nd']]);
  });

  it('reads a semicolon CSV, as Excel saves one in much of Europe', () => {
    expect(
      rowsOf('Invitados.csv', new TextEncoder().encode('Nombre;Correo\nAna;ana@mail.es\n'))?.rows,
    ).toEqual([{ row: 2, cells: ['Ana', 'ana@mail.es'] }]);
  });

  it('reads a TSV by its tabs', () => {
    expect(
      rowsOf('Guests.tsv', new TextEncoder().encode('Name\tEmail\nAda\ta@b.co\n'))?.rows,
    ).toEqual([{ row: 2, cells: ['Ada', 'a@b.co'] }]);
  });
});

describe('sheetOf', () => {
  it('takes the first row with anything in it as the headings, and keeps each row’s number in the file', () => {
    expect(sheetOf([[], ['Name'], ['Ada'], [''], ['Tomás']])).toEqual({
      headings: ['Name'],
      rows: [
        { row: 3, cells: ['Ada'] },
        { row: 5, cells: ['Tomás'] },
      ],
    });
  });
});

describe('a 5,000-row file', () => {
  it('is read and checked in well under 3 s', () => {
    const lines = Array.from(
      { length: 5_000 },
      (_, at) => `Guest ${at},guest${at}@mail.com,+44 7400 ${String(100_000 + at)},1,Vegetarian`,
    );
    const text = `Name,Email,Mobile,Plus ones,Diet\n${lines.join('\n')}\n`;
    const started = performance.now();
    const sheet = rowsOf('Guests.csv', new TextEncoder().encode(text));
    if (sheet == null) throw new Error('no sheet');
    const { problems } = analyse(sheet.rows, columnsOf(sheet), {
      groups: [],
      guests: [],
      homeCountry: null,
    });

    expect(sheet.rows).toHaveLength(5_000);
    expect(problems).toEqual([]);
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});
