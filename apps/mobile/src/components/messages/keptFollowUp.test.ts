import { describe, expect, it } from 'vitest';

import { keptFollowUp } from './keptFollowUp.ts';

describe('a cancelled follow-up’s words in the off Write a follow-up field (sc-178356)', () => {
  it('shows the kept words once nobody is left to send them to', () => {
    expect(keptFollowUp(0, 'See you at six')).toBe('See you at six');
  });

  it('keeps the placeholder while anyone is still on the list', () => {
    expect(keptFollowUp(2, 'See you at six')).toBeUndefined();
  });

  it('keeps the placeholder away from a follow-up, or with nothing kept', () => {
    expect(keptFollowUp(undefined, 'See you at six')).toBeUndefined();
    expect(keptFollowUp(0, undefined)).toBeUndefined();
    expect(keptFollowUp(0, '')).toBeUndefined();
  });
});
