import { describe, expect, it } from 'vitest';

import { durationWords } from './assistantConversation.ts';

describe("the assistant's conversation (sc-3982)", () => {
  it('writes Working’s duration in the locale’s own short unit', () => {
    expect(durationWords(4, 'en-GB')).toBe('4 secs');
    expect(durationWords(4.9, 'fr')).toMatch(/^4\s?s$/u);
    expect(durationWords(4, 'en-GB')).not.toBe('4s');
  });
});
