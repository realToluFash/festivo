import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../../test-styles.ts';

describe('Service’s notice icons beside words that wrap (sc-220345)', () => {
  it.each([
    ['service.css', '.sf-offline > svg'],
    ['runOut.css', '.rout-title > svg'],
    ['runOut.css', '.rout-now > svg'],
  ])('keeps the icon full size in %s', (sheet, selector) => {
    expect(cssRule(selector, stylesheet(import.meta.dirname, sheet))).toContain('flex: none;');
  });
});
