import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'serviceRoom.css');
const ONE_COLUMN = containerBlock('(width < 58.5rem)');
const BLOCKS = containerBlock('(width < 40rem)');
const TWO_BY_TWO = containerBlock('(33rem <= width < 40rem)');
const ROOM = '.sr-room,\n.sr-room[data-panel]';

function containerBlock(query: string): string {
  return mediaBlock(query, SHEET.replaceAll(`@container sr-room ${query} {`, `@media ${query} {`));
}

describe('Service’s Plan, List and panel where two columns do not fit (sc-215199)', () => {
  it('measures the room, not the window, and switches at 58.5rem, 40rem and 33rem only', () => {
    expect(cssRule('.sr-fit', SHEET)).toContain('container: sr-room / inline-size;');
    expect(SHEET.match(/@container [^{]+(?= \{)/gu)).toEqual([
      '@container sr-room (width < 58.5rem)',
      '@container sr-room (width < 40rem)',
      '@container sr-room (33rem <= width < 40rem)',
    ]);
  });

  it('gives an open table’s panel the width Alerts has, so opening one never narrows List', () => {
    expect(SHEET).toContain(
      `${ROOM} {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) 340px;`,
    );
    expect(SHEET).not.toContain('400px');
  });

  it('stands the second column under the room, no longer stuck to the window', () => {
    expect(ONE_COLUMN).toMatch(
      /\.sr-room,\s+\.sr-room\[data-panel\] \{\s+grid-template-columns: minmax\(0, 1fr\);/u,
    );
    expect(cssRule('.sr-side', ONE_COLUMN)).toContain('position: static;');
  });

  it('draws List’s rows as blocks, two by two from 33rem, each value beside its column’s name', () => {
    expect(cssRule('.sr-table tbody tr', BLOCKS)).toMatch(
      /display: grid;\s+grid-template-columns: minmax\(0, 1fr\);/u,
    );
    expect(cssRule('.sr-table tbody tr', TWO_BY_TWO)).toContain(
      'grid-template-columns: repeat(2, minmax(0, 1fr));',
    );
    expect(cssRule('.sr-label', SHEET)).toContain('display: none;');
    expect(cssRule('.sr-label', BLOCKS)).toContain('display: block;');
  });

  it('hides the headings that do not sort from sight only', () => {
    const heads = cssRule('.sr-table th:not([aria-sort])', BLOCKS);
    expect(heads).toContain('clip-path: inset(50%);');
    expect(heads).not.toMatch(/display:|visibility:/u);
  });
});
