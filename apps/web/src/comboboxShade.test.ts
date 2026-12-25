import { describe, expect, it } from 'vitest';

import { STYLES, cssRule, stylesheet } from './test-styles.ts';

const PRICING = stylesheet(import.meta.dirname, 'routes/public/pricing.css');
const EVENT_PAGE = stylesheet(import.meta.dirname, 'components/eventPage.css');

describe('A typeahead list’s shade (sc-163970)', () => {
  it.each([
    ['Country', PRICING, 'pr-combo-option', '.pr-combo-option.is-active'],
    ['Time zone', STYLES, 'tz-option', '.tz-option-active'],
    ['Address suggestions', EVENT_PAGE, 'ev-option', '.ev-option.is-active'],
  ])('is on %s’s active row alone, never the row under the pointer', (_, sheet, option, active) => {
    expect(sheet).not.toMatch(new RegExp(`\\.${option}:hover`, 'u'));
    expect(cssRule(active, sheet)).toContain('background');
  });
});
