import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';

const GUESTS = stylesheet(import.meta.dirname, 'guests.css');
const PHONE = stylesheet(import.meta.dirname, 'phone.css');

describe('the top of a desk page under the phone bar (sc-160238, qa2 #174292)', () => {
  it("keeps the Guests title's word whole, its buttons wrapping under it, as the product's top", () => {
    expect(cssRule('.gs-top', GUESTS)).toContain('flex-wrap: wrap;');
    expect(cssRule('.gs-title', GUESTS)).toContain('flex: 1 1 auto;');
    expect(cssRule('.gs-title', GUESTS)).not.toContain('min-width: 0;');
  });

  it("keeps the pill's invitations line to one line, cut short", () => {
    const rule = cssRule(
      '.dp-bar .today-side .sw-opener-waiting,\n  .dp-fit .today-side .sw-opener-waiting',
      PHONE,
    );

    expect(rule).toContain('white-space: nowrap;');
    expect(rule).toContain('text-overflow: ellipsis;');
  });
});
