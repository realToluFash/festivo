import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const PANEL = stylesheet(import.meta.dirname, 'assistantPanel.css');

describe('the assistant panel’s sheet, as its demo draws it (sc-3982)', () => {
  it('is 420 px wide, its column holding its right margin too', () => {
    expect(
      cssRule('.shell.is-bandless:has(> .ap)', mediaBlock('(width > 40rem)', PANEL)),
    ).toContain('calc(420px + var(--spaceMd))');
  });

  it('draws its buttons with none of the browser’s border or fill, as the demo’s desk does', () => {
    const reset = cssRule(':where(.ap, .ap-top) button', PANEL);

    expect(reset).toContain('border: 0;');
    expect(reset).toContain('background: none;');
    expect(reset).toContain('font: inherit;');
  });

  it('holds its visually hidden words inside the list that scrolls, so they cannot lengthen the page (sc-3996)', () => {
    const body = cssRule('.ap-body', PANEL);

    expect(body).toContain('position: relative;');
    expect(body).toContain('overflow-y: auto;');
  });

  it('draws no ring round Unavailable’s line when focus lands on it', () => {
    expect(cssRule('.ap-button-line', PANEL)).toContain('outline: none;');
  });

  it('wraps Start again under a whole title at a phone’s width, after the base rules so flex: 1 cannot undo it (sc-164655)', () => {
    const phone = PANEL.lastIndexOf('@media (width <= 40rem) {');
    const header = mediaBlock('(width <= 40rem)', PANEL.slice(phone));

    expect(phone).toBeGreaterThan(PANEL.indexOf('\n.ap-titles {'));
    expect(cssRule('.ap-head', header)).toContain('flex-wrap: wrap;');
    expect(cssRule('.ap-titles', header)).toContain('flex-basis: 8rem;');
    expect(cssRule('.ap-head > .ap-text', header)).toContain('order: 1;');
  });

  it('steps an area’s side padding in beside the panel, but leaves Seating and Messages edge to edge (sc-3993)', () => {
    const desk = mediaBlock('(width > 40rem)', PANEL);

    expect(
      cssRule('.shell:has(> .ap) .shell-content.is-card:not(:has(> :is(.st, .ev-msgs)))', desk),
    ).toContain('padding-inline: var(--spaceXxl);');
  });
});
