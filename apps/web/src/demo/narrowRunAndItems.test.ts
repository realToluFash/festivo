import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const RUN_SHEET = stylesheet(import.meta.dirname, 'runView.css');
const RUN = mediaBlock('(width <= 40rem)', RUN_SHEET);
const RUN_BLOCKS = RUN_SHEET.slice(
  RUN_SHEET.indexOf('@container rv-track (width < 46rem) {'),
  RUN_SHEET.indexOf('@container rv-track (width < 24rem) {'),
);
const RUN_STACKED = RUN_SHEET.slice(
  RUN_SHEET.indexOf('@container rv-track (width < 24rem) {'),
  RUN_SHEET.indexOf('@media (width <= 40rem) {'),
);
const MENU = mediaBlock('(width <= 40rem)', stylesheet(import.meta.dirname, 'menu.css'));

describe('the run of show and Menu’s Items at 400% zoom, 320 CSS px (sc-32279)', () => {
  it('puts Mark beside an item’s start, its name and owner under them', () => {
    expect(cssRule('.rv-row', RUN)).toMatch(
      /grid-template-areas:\s+'starts act'\s+'lasts act'\s+'item item'/u,
    );
  });

  it('gives an item’s field the row, its buttons under it', () => {
    expect(cssRule('.mn-item-row', MENU)).toContain('flex-wrap: wrap;');
    expect(cssRule('.mn-item-main', MENU)).toContain(
      'flex-basis: calc(100% - var(--mnItemN) - var(--spaceSm));',
    );
  });

  it('lets a choice’s name shrink and wrap between words beside its glyph, its tag under it', () => {
    const name = cssRule('.mn-choice-item-name', MENU);

    expect(name).toContain('flex: 1 1 calc(100% - var(--mnChoiceGlyph) - var(--spaceSm));');
    expect(name).toContain('min-width: 0;');
    expect(name).toContain('overflow-wrap: break-word;');
    expect(cssRule('.mn-choice-item-name + *', MENU)).toContain(
      'margin-inline-start: calc(var(--mnChoiceGlyph) + var(--spaceSm));',
    );
  });
});

describe('the run of show where its columns leave Item too little room (sc-206777)', () => {
  it('measures the track, not the window, as the sidebar and the Assistant take their share', () => {
    expect(cssRule('.rv-track', RUN_SHEET)).toContain('container: rv-track / inline-size;');
  });

  it('makes each item a block, its name beside its start and its owner under the name', () => {
    expect(cssRule('.rv-table,\n  .rv-table tbody', RUN_BLOCKS)).toContain('display: block;');
    expect(cssRule('.rv-row', RUN_BLOCKS)).toMatch(
      /display: grid;\s+grid-template-areas:\s+'starts item act'\s+'lasts owner act'/u,
    );
    expect(cssRule('.rv-row .rv-act-col', RUN_BLOCKS)).toContain('grid-area: act;');
  });

  it('stacks a track under 24rem in a wide window as it does at 320 px (sc-210545)', () => {
    const stacked = cssRule('.rv-row', RUN_STACKED);

    expect(stacked).toContain('grid-template-areas:');
    expect(stacked).toBe(cssRule('.rv-row', RUN));
    expect(cssRule('.rv-row .rv-item', RUN_STACKED)).toBe(cssRule('.rv-row .rv-item', RUN));
  });

  it('keeps the column names for a screen reader, out of sight', () => {
    expect(cssRule('.rv-table thead', RUN_BLOCKS)).toContain('clip-path: inset(50%);');
  });
});
