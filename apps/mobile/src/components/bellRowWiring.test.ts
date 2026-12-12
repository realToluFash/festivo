import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ROW_LINE_LINE, ROW_TITLE, ROW_TITLE_LINE, rowUnder } from './bellRowSizes.ts';

const parts = readFileSync(join('src', 'components', 'BellParts.tsx'), 'utf8');
const item = parts.slice(parts.indexOf('function BellItem'), parts.indexOf('const styles'));

describe('a bell row keeps main’s spacing and the title’s size over its lines (sc-102956)', () => {
  it('caps the lines at the title drawn at this weight, else at the title at the text size', () => {
    expect(rowUnder({ weight: 'bold', size: 30 }, 'bold', 2)).toBe(30);
    expect(rowUnder({ weight: 'medium', size: 30 }, 'bold', 2)).toBe(ROW_TITLE * 2);
    expect(rowUnder(null, 'medium', 1.5)).toBe(ROW_TITLE * 1.5);
  });

  it('draws the title at 1.35 and each line at 1.4, as main did', () => {
    expect([ROW_TITLE_LINE, ROW_LINE_LINE]).toEqual([1.35, 1.4]);
    expect(item).toMatch(/line=\{ROW_TITLE_LINE\}/u);
    expect(item.match(/line=\{ROW_LINE_LINE\}/gu)).toHaveLength(2);
  });

  it('caps its lines at that size and keys the title by its weight', () => {
    expect(item.match(/labelStart\(ROW_LINE, fontScale, under\)/gu)).toHaveLength(2);
    expect(item).toMatch(/key=\{weight\}/u);
  });
});
