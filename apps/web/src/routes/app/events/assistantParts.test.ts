import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { backOnWords, costWords } from './assistantParts.ts';

const t = i18next.t.bind(i18next);

const DRAFTING = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
  backOn: null,
};

describe('the cost line over the chips (sc-3993)', () => {
  it('shows the cost before the request, included drafts first', () => {
    expect(costWords(t, DRAFTING)).toBe('12 of 100 included drafts left this month');
    expect(costWords(t, { ...DRAFTING, includedLeft: 0 })).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
    expect(costWords(t, { ...DRAFTING, includedTotal: 'unlimited' })).toBeNull();
    expect(backOnWords('2027-01-01', 'en-GB', new Date('2026-12-12'))).toBe('1 January 2027');
    expect(backOnWords('2026-12-31', 'en-GB', new Date('2026-12-12'))).toBe('31 December');
  });
});
