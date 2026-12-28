import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LIST_GAP, listColumns, onePerLine, shareOut } from './seatingListColumns.ts';

const sum = (widths: readonly number[]) => widths.reduce((all, width) => all + width, 0);
const DEFAULT = { room: 590, name: 130, section: 52, seats: 40, seated: 70, pill: 0 };
const LARGE = { room: 379, name: 169, section: 75, seats: 80, seated: 100, pill: 0 };

describe('the List’s columns keep their words whole (sc-204943)', () => {
  it('waits for every width', () => {
    expect(listColumns({ ...DEFAULT, room: 0 })).toBeNull();
    expect(listColumns({ ...DEFAULT, seated: 0 })).toBeNull();
  });

  it('keeps today’s four shares where every word fits its share', () => {
    const columns = listColumns(DEFAULT);

    expect(columns?.under).toBe(false);
    expect(columns?.widths).toEqual([1.4, 1, 0.7, 2].map((n) => Math.floor((566 * n) / 5.1)));
  });

  it('widens a column to its widest word, the others sharing what is left', () => {
    const columns = listColumns({ ...LARGE, room: 590 });

    expect(columns?.under).toBe(false);
    expect(columns?.widths[0]).toBe(170);
    expect(columns?.widths[2]).toBe(81);
    expect(sum(columns?.widths ?? [])).toBeLessThanOrEqual(590 - 3 * LIST_GAP);
  });

  it('puts Name on its own line where the four do not fit, the other three whole under it', () => {
    const columns = listColumns(LARGE);

    expect(columns?.under).toBe(true);
    expect(columns?.widths).toHaveLength(3);
    [LARGE.section, LARGE.seats, LARGE.seated].forEach((need, i) =>
      expect(columns?.widths[i]).toBeGreaterThan(need),
    );
    expect(sum(columns?.widths ?? [])).toBeLessThanOrEqual(379 - 2 * LIST_GAP);
  });

  it('puts Name on its own line where one long word would take more than half the row', () => {
    expect(listColumns({ ...DEFAULT, name: 280 })?.under).toBe(false);
    expect(listColumns({ ...DEFAULT, name: 290 })?.under).toBe(true);
  });

  it('leaves Seat here its room, so the values stay under their headings', () => {
    const columns = listColumns({ ...DEFAULT, pill: 110 });

    expect(sum(columns?.widths ?? [])).toBeLessThanOrEqual(590 - 110 - 4 * LIST_GAP);
  });

  it('shares the line by need where even three do not fit', () => {
    const columns = listColumns({ ...LARGE, seated: 400 });

    expect(columns?.under).toBe(true);
    expect(sum(columns?.widths ?? [])).toBeLessThanOrEqual(379 - 2 * LIST_GAP);
  });

  it('shares nothing out when the needs are wider than the room', () => {
    expect(shareOut(100, [1, 1], [60, 60])).toBeNull();
    expect(shareOut(120, [1, 1], [60, 60])).toEqual([60, 60]);
  });

  it('measures one word to a line, a hyphenated name as the two it is drawn as', () => {
    expect(onePerLine(['Table 11', 'Table 9', 'Mange-debout'])).toBe(
      'Table\n11\n9\nMange-\ndebout',
    );
  });
});

describe('the tablet List draws by those columns (sc-204943)', () => {
  const list = readFileSync(
    join(__dirname, '..', 'components', 'seating', 'SeatingTabletList.tsx'),
    'utf8',
  );

  it('measures the words of the tab shown, and Seat here only while a party is picked', () => {
    for (const words of ['placeName', 'listShapeWords', 'sectionWords', 'countWords'])
      expect(list).toMatch(new RegExp(`: listed\\.map\\(\\(row\\) => ${words}\\(`, 'u'));
    expect(list).toContain("pill: party == null ? null : t('seating.seatHere')");
    expect(list).toContain('{columns.measure}');
    expect(list).toContain('onLayout={columns.onRoom}');
  });

  it('gives a heading and its values one width', () => {
    expect(list).toContain('columns.cell(i)');
    for (const i of [1, 2, 3]) expect(list).toContain(`cell(${i})`);
    expect(list.match(/<ListCells under=\{under\}>/gu)).toHaveLength(2);
  });

  it('keeps one column beside the assistant’s panel', () => {
    expect(list).toContain('const under = !beside && columns.under;');
    expect(list).toContain('beside ? styles.side : !under && cell(0)');
  });
});
