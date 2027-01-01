import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'howServiceWent.css');
const STACKED = containerBlock('(width < 48rem)');
const TWO_BY_TWO = containerBlock('(33rem <= width < 48rem)');
const ROW = '.went-table :is(tbody, tfoot) tr';
const CLIPPED =
  /position: absolute;\s+width: 1px;\s+height: 1px;\s+overflow: hidden;\s+clip-path: inset\(50%\);/u;

function containerBlock(query: string): string {
  return mediaBlock(
    query,
    SHEET.replaceAll(`@container went-report ${query} {`, `@media ${query} {`),
  );
}

describe('the How service went report where its tables run out of room (sc-211473)', () => {
  it('measures the report, not the window, and switches at 48rem and 33rem only', () => {
    expect(cssRule('.went-page', SHEET)).toContain('container: went-report / inline-size;');
    expect(SHEET.match(/@container [^{]+(?= \{)/gu)).toEqual([
      '@container went-report (width < 48rem)',
      '@container went-report (33rem <= width < 48rem)',
    ]);
  });

  it('reads the header in one column, Download CSV under the words', () => {
    expect(cssRule('.went-head-row', STACKED)).toMatch(
      /flex-direction: column;\s+align-items: flex-start;/u,
    );
  });

  it('stacks each row as a block, its figures one under another, two by two from 33rem', () => {
    expect(cssRule(ROW, STACKED)).toMatch(
      /display: grid;\s+grid-template-columns: minmax\(0, 1fr\);/u,
    );
    expect(cssRule(ROW, TWO_BY_TWO)).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
  });

  it('draws each figure’s heading beside it only in a stacked row', () => {
    expect(cssRule('.went-label', SHEET)).toContain('display: none;');
    expect(cssRule('.went-label', STACKED)).toContain('display: block;');
  });

  it('hides the column headings from sight only, so a screen reader still says them', () => {
    const heads = cssRule('.went-table thead', STACKED);
    expect(heads).toMatch(CLIPPED);
    expect(heads).not.toMatch(/display:|visibility:/u);
  });

  it('hides a blank wait from sight only, so Trays is not read as Median wait', () => {
    const blank = cssRule('.went-table :is(tbody, tfoot) td:empty', STACKED);
    expect(blank).toMatch(CLIPPED);
    expect(blank).not.toMatch(/display:|visibility:/u);
  });

  it('puts a figure of two lines under its heading, so both lines start on one edge', () => {
    expect(cssRule('.went-figure:has(.went-line-of + .went-line-of)', STACKED)).toContain(
      'flex-basis: 100%;',
    );
  });

  it('leaves the narrow page to the shell’s own padding, so the cards fill the width', () => {
    const narrow = mediaBlock('(width <= 40rem)', SHEET);
    expect(cssRule('.went.desk-page', narrow)).toContain('padding: 0;');
    expect(cssRule('.went-card,\n  .went-failed', narrow)).toContain('padding: var(--spaceXl);');
  });
});
