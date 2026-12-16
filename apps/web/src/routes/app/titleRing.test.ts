import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../test-styles.ts';

const PARTS = stylesheet(`${import.meta.dirname}/../../components`, 'SettingsParts.css');
const LIBRARY = stylesheet(`${import.meta.dirname}/menu`, 'menuLibrary.css');
const PHONE = mediaBlock('(width <= 40rem)', LIBRARY);

describe("a page title's focus ring goes round its words (sc-123246)", () => {
  it('ends the title with its words and gives the rest of the row to the space after it', () => {
    expect(cssRule('.desk-title', PARTS)).toContain('flex: 1;');
    const title = cssRule('.shell .desk-title', PARTS);
    expect(title).toContain('max-width: max-content;');
    expect(title).toContain('margin-inline-end: auto;');
  });

  it("leaves Menu library's actions to follow the title's space, not to take half of it", () => {
    expect(cssRule('.lib-top-acts', LIBRARY)).not.toContain('margin-left');
  });

  it("keeps Menu library's title on a line of its own at a phone without stretching it", () => {
    expect(cssRule('.lib-page .desk-title', PHONE)).toContain('flex: 1 1 auto;');
    expect(cssRule('.lib-page .desk-top', PHONE)).toContain('row-gap: 0;');
    const breaks = cssRule('.lib-page .desk-top::before', PHONE);
    expect(breaks).toContain('flex-basis: 100%;');
    expect(breaks).toContain('order: 1;');
    expect(breaks).toContain('margin-bottom: var(--spaceMd);');
    expect(cssRule('.lib-page .desk-top > :not(.desk-title)', PHONE)).toContain('order: 2;');
  });
});
