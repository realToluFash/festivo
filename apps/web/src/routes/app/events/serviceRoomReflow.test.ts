import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'room.css');
const ONE_COLUMN = containerBlock('(width < 58.5rem)');
const BLOCKS = containerBlock('(width < 40rem)');
const NARROW_WINDOW = mediaBlock('(width <= 40rem)', SHEET);
const TWO_BY_TWO = containerBlock('(33rem <= width < 40rem)');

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

  it('keeps a name to one line up to 7rem and asks for a state’s line, so a long one wraps inside the card', () => {
    const name = cssRule('.sr-table .sr-row-button', SHEET);
    expect(name).toContain('width: max-content;');
    expect(name).toContain('max-width: 7rem;');
    expect(cssRule('.sr-table th:nth-child(4)', SHEET)).toContain('width: 10.6875rem;');
    expect(cssRule('.sr-table .sr-row-button', ONE_COLUMN)).toMatch(
      /width: auto;\s+max-width: none;/u,
    );
    expect(SHEET).not.toMatch(/\.sr-table[^{}]*\{[^}]*white-space: nowrap;/u);
  });

  it('asks for the longer Behind of Spanish and Portuguese, and keeps English’s width (sc-215199)', () => {
    const asks = (table: string) => cssRule(`.sr-table:where(${table}) th:nth-child(4)`, SHEET);
    expect(asks(`[data-behind='minutes']:lang(pt)`)).toContain('width: 10.75rem;');
    expect(asks(`[data-behind='minutes']:lang(es)`)).toContain('width: 10.8125rem;');
    expect(asks(`[data-behind='hundreds']:lang(es)`)).toContain('width: 11.1875rem;');
    expect(asks(`[data-behind='hundreds']:lang(pt)`)).toContain('width: 10.9375rem;');
  });

  it('gives Portuguese’s Behind from 100 minutes half of State’s right padding (sc-215199)', () => {
    expect(
      cssRule(
        `.sr-table:where([data-behind='hundreds']:lang(pt)) :is(th, td):where(:nth-child(4))`,
        SHEET,
      ),
    ).toContain('padding-right: var(--spaceXxs);');
  });

  it('never makes a name’s button narrower than its longest word, except in a block', () => {
    expect(cssRule('.sr-table .sr-row-button', SHEET)).toContain('min-width: min-content;');
    expect(cssRule('.sr-table .sr-row-button', BLOCKS)).toContain('min-width: 0;');
  });

  it('breaks a long name inside its tile on Plan, and keeps the covers beside it whole', () => {
    expect(cssRule('.sr-tile-head > strong', SHEET)).toContain('min-width: 0;');
    expect(cssRule('.sr-tile-head > .rk-meta', SHEET)).toContain('flex: none;');
  });

  it('keeps Close whole and on one line beside a long table name', () => {
    expect(cssRule('.sr-panel-words', SHEET)).toContain('min-width: 0;');
    const close = cssRule('.sr-panel-head > .button', SHEET);
    expect(close).toContain('flex: none;');
    expect(close).toContain('white-space: nowrap;');
  });

  it('gives the cards the demo’s 16 px up to a 640 px window, and the reason’s error the demo’s space', () => {
    expect(cssRule('.sr-room .rk-card:not(.sr-section)', NARROW_WINDOW)).toContain(
      'padding: var(--spaceXl);',
    );
    expect(cssRule('.sr-decline .field-error', SHEET)).toContain('margin-block: 1em;');
  });

  it('hides the headings that do not sort from sight only', () => {
    const heads = cssRule('.sr-table th:not([aria-sort])', BLOCKS);
    expect(heads).toContain('clip-path: inset(50%);');
    expect(heads).not.toMatch(/display:|visibility:/u);
  });
});
