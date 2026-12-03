import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'events.css');
const NARROW_DESK = mediaBlock('(40rem < width <= 45rem)', SHEET);

describe('The Events strip from 641 to 720 px fits its words in every language (sc-121685)', () => {
  it('puts each count and the tick under its word', () => {
    expect(cssRule('.ev-list-tabs > .ev-tab', NARROW_DESK)).toMatch(/flex-wrap: wrap;/u);
    expect(cssRule('.ev-list-tabs > .ev-tab::before', NARROW_DESK)).toMatch(/flex-basis: 100%;/u);
    expect(cssRule('.ev-list-tabs .ev-tab-count', NARROW_DESK)).toMatch(/order: 3;/u);
  });

  it('leaves the Enquiries strip, and never lets the desk strip scroll or clip its focus ring', () => {
    expect(NARROW_DESK).not.toMatch(/\.ev-tabs\b/u);
    expect(NARROW_DESK).not.toMatch(/overflow|outline/u);
  });
});
