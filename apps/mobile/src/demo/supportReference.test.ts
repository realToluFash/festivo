import { describe, expect, it } from 'vitest';

import {
  REFERENCE_WORDS,
  SAMPLE_CORRELATION_ID,
  referenceOf,
  referenceWords,
} from './supportReference.ts';

describe('referenceOf', () => {
  it('reads the last eight characters in capitals, four and four', () => {
    expect(referenceOf(SAMPLE_CORRELATION_ID)).toBe('A1B2-C3D4');
    expect(referenceOf('00000000-0000-4000-8000-0000a1b2c3d4')).toBe('A1B2-C3D4');
  });

  it('gives nothing when the refusal carries no id', () => {
    expect(referenceOf(undefined)).toBeNull();
    expect(referenceOf(null)).toBeNull();
    expect(referenceOf('')).toBeNull();
  });

  it('gives nothing for a tail that is not eight hex characters', () => {
    expect(referenceOf('abc')).toBeNull();
    expect(referenceOf('7c9e6679-7425-40de-944b-e07f-a1b2c3')).toBeNull();
  });
});

describe('referenceWords', () => {
  it('has the three words in every language', () => {
    for (const words of Object.values(REFERENCE_WORDS)) {
      expect(words.reference).not.toBe('');
      expect(words.copy).not.toBe('');
      expect(words.copied).not.toBe('');
    }
  });

  it('takes the language and falls back to English', () => {
    expect(referenceWords('fr-FR').copy).toBe('Copier la référence');
    expect(referenceWords('pt').reference).toBe('Referência');
    expect(referenceWords('de').copied).toBe('Copied');
    expect(referenceWords(undefined).reference).toBe('Reference');
  });
});
