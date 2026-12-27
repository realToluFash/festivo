import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SECTION_SWATCH } from '../../kit/seatingRowRoom.ts';

const read = (name: string) =>
  readFileSync(join('src', 'components', 'seating', `${name}.tsx`), 'utf8');
const tablet = read('SeatingTablet');
const panel = read('SeatingArrangePanel');
const tables = read('SeatingTables');
const swatch = read('SeatingSwatch');

describe('Seating’s title and section swatches as the demo draws them (sc-206763)', () => {
  it('tightens the title by 0.02 of its size, on its side and upright', () => {
    expect(tablet).toMatch(/SIDE_TITLE = \{ size: 24,.*letterSpacing: 24 \* -0\.02/u);
    expect(tablet).toMatch(/UPRIGHT_TITLE = \{ size: 30,.*letterSpacing: 30 \* -0\.02/u);
    expect(tablet).toContain('style={[styles.grow, titleLook.style]}');
  });

  it('gives the upright title row 52, free to grow', () => {
    expect(tablet).toMatch(/uprightHead: \{ minHeight: 52,[^}]*paddingVertical: 0 \}/u);
  });

  it('ends the title row on its side with the demo’s line and right edge, and draws no other line over the room (sc-209795)', () => {
    const demo = readFileSync(join('src', 'demo', 'seating', 'SeatingTablet.tsx'), 'utf8');
    const demoHead = /\n {2}head: \{([^}]*)\}/u.exec(demo)?.[1] ?? '';
    const sideHead = /\n {2}sideHead: \{([^}]*)\}/u.exec(tablet)?.[1] ?? '';
    for (const line of [
      'rowGap: tokens.spaceSm,',
      'paddingRight: tokens.spaceXl,',
      'borderBottomWidth: 1,',
      'borderBottomColor: tokens.colorBorder,',
    ]) {
      expect(demoHead).toContain(line);
      expect(sideHead).toContain(line);
    }
    expect(tablet).toContain("kind === 'tabletLandscape' ? styles.sideHead : styles.uprightHead,");
    expect(tablet).toContain("  side: { flex: 1, flexDirection: 'row' },");
  });

  it('draws a line under the view-only sentence only when no sharing band is under it (sc-209795)', () => {
    expect(tablet).toContain('const bandShows = !strip && seatingKeyboard.cover <= 0;');
    expect(tablet).toContain('style={[styles.sideSummary, !bandShows && styles.sideSummaryLast]}');
    expect(tablet).toContain('  sideSummary: { paddingVertical: tokens.spaceSm },');
    expect(tablet).toMatch(/sideSummaryLast: \{ borderBottomWidth: 1,/u);
  });

  it('draws every section swatch through one circle, at 20, 16 and 12', () => {
    expect(SECTION_SWATCH).toBe(20);
    expect(panel).toContain('const CHOICE_SWATCH = 16;');
    expect(tables).toContain('const SWATCH = 12;');
    expect(panel.match(/<SeatingSwatch\b/gu)).toHaveLength(3);
    expect(tables.match(/<SeatingSwatch\b/gu)).toHaveLength(2);
    expect(swatch).toContain('borderRadius: side / 2');
    expect(swatch).toMatch(/none: \{[^}]*borderStyle: 'dashed'/u);
  });
});
