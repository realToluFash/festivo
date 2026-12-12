import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'phoneFit.css');
const UNDER_THE_WORD = mediaBlock('(width <= 45rem)', SHEET);
const PHONE = mediaBlock('(width <= 40rem)', SHEET);

describe('the Events strip up to 720 px fits its words in every language (sc-121685)', () => {
  it('puts each count and the tick under its word', () => {
    expect(cssRule('.fits-phone .ev-list-tabs > .ev-tab', UNDER_THE_WORD)).toMatch(
      /flex-wrap: wrap;/u,
    );
    expect(cssRule('.fits-phone .ev-list-tabs > .ev-tab::before', UNDER_THE_WORD)).toMatch(
      /flex-basis: 100%;/u,
    );
    expect(cssRule('.fits-phone .ev-list-tabs .ev-tab-count', UNDER_THE_WORD)).toMatch(
      /order: 3;/u,
    );
  });

  it('scrolls the strip and insets its ring only at 640 px and under', () => {
    expect(UNDER_THE_WORD).not.toMatch(/overflow|outline/u);
    expect(cssRule('.fits-phone .ev-list-tabs', PHONE)).toMatch(/overflow: auto hidden;/u);
    expect(cssRule('.fits-phone .ev-list-tabs > .ev-tab:focus-visible', PHONE)).toMatch(
      /outline-offset: -2px;/u,
    );
  });

  it('keeps the under-the-word layout in one block, and leaves the other strips', () => {
    expect(SHEET.match(/\.ev-tab::before/gu)).toHaveLength(1);
    expect(UNDER_THE_WORD).not.toMatch(/\.ev-tabs\b/u);
  });
});
