import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'events.css');
const UNDER_THE_WORD = mediaBlock('(width <= 45rem)', SHEET);

describe('The Events strip up to 720 px fits its words in every language (sc-121685)', () => {
  it('puts each count and the tick under its word', () => {
    expect(cssRule('.ev-list-tabs > .ev-tab', UNDER_THE_WORD)).toMatch(/flex-wrap: wrap;/u);
    expect(cssRule('.ev-list-tabs > .ev-tab::before', UNDER_THE_WORD)).toMatch(
      /flex-basis: 100%;/u,
    );
    expect(cssRule('.ev-list-tabs .ev-tab-count', UNDER_THE_WORD)).toMatch(/order: 3;/u);
  });

  it('leaves the Enquiries strip, and lets the strip scroll and inset its ring only at 640 px and under', () => {
    expect(UNDER_THE_WORD).not.toBe('');
    expect(UNDER_THE_WORD).not.toMatch(/\.ev-tabs\b/u);
    expect(UNDER_THE_WORD).not.toMatch(/overflow|outline/u);
    expect(mediaBlock('(width <= 40rem)', SHEET)).toMatch(
      /overflow: auto hidden;[\s\S]*outline-offset: -2px;/u,
    );
  });

  it('keeps the under-the-word layout in one block', () => {
    expect(SHEET.match(/\.ev-tab::before/gu)).toHaveLength(1);
  });
});
