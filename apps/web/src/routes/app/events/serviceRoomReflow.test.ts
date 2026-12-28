import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'room.css');
const SQUEEZED = containerBlock('(width < 67.5rem)');
const ONE_COLUMN = containerBlock('(width < 58.5rem)');
const BLOCKS = containerBlock('(width < 40rem)');
const TWO_BY_TWO = containerBlock('(33rem <= width < 40rem)');

function containerBlock(query: string): string {
  return mediaBlock(query, SHEET.replaceAll(`@container sr-room ${query} {`, `@media ${query} {`));
}

describe('Service’s Plan, List and panel where two columns do not fit (sc-215199)', () => {
  it('measures the room, not the window, and switches at 67.5rem, 58.5rem, 40rem and 33rem only', () => {
    expect(cssRule('.sr-fit', SHEET)).toContain('container: sr-room / inline-size;');
    expect(SHEET.match(/@container [^{]+(?= \{)/gu)).toEqual([
      '@container sr-room (width < 67.5rem)',
      '@container sr-room (width < 58.5rem)',
      '@container sr-room (width < 40rem)',
      '@container sr-room (33rem <= width < 40rem)',
    ]);
  });

  it('gives an open table’s panel the width Alerts has, so opening one never narrows List', () => {
    expect(SHEET).toContain(
      `.sr-room {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) 340px;`,
    );
    expect(SHEET).not.toContain('400px');
  });

  it('stands the second column under the room, no longer stuck to the window', () => {
    expect(cssRule('.sr-room', ONE_COLUMN)).toContain('grid-template-columns: minmax(0, 1fr);');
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

  it('breaks a word wider than its block, and never one in the table', () => {
    expect(cssRule('.sr-table :is(span, button)', SHEET)).toContain('overflow-wrap: inherit;');
    expect(cssRule('.sr-table tbody td,\n  .sr-table tr[data-open] td', BLOCKS)).toContain(
      'overflow-wrap: break-word;',
    );
    expect(cssRule('.sr-table tbody td > :is(span, .sr-cell)', BLOCKS)).toContain('min-width: 0;');
  });

  it('wraps a long table name or state at its spaces wherever the table is squeezed, and not at 1440', () => {
    const lines = '.sr-table .sr-row-button,\n  .sr-table .sr-state';
    expect(cssRule(lines, SQUEEZED)).toContain('white-space: normal;');
    expect(SHEET.match(/white-space: normal;/gu)).toHaveLength(1);
    expect(cssRule('.sr-table .sr-row-button,\n.sr-table .sr-state', SHEET)).toContain(
      'white-space: nowrap;',
    );
  });

  it('hides the headings that do not sort from sight only', () => {
    const heads = cssRule('.sr-table th:not([aria-sort])', BLOCKS);
    expect(heads).toContain('clip-path: inset(50%);');
    expect(heads).not.toMatch(/display:|visibility:/u);
  });
});
