import { describe, expect, it } from 'vitest';

import { LANGUAGE_STATES, languageStart, lineShown } from './languageSheetModel.ts';

describe('the Language sheet demo (sc-77159)', () => {
  it('opens each state as its board draws it', () => {
    expect(languageStart('language')).toEqual({
      open: true,
      locale: 'en',
      doneUnder: false,
      lineGoes: false,
    });
    expect(languageStart('languageFr')).toEqual({
      open: true,
      locale: 'fr',
      doneUnder: false,
      lineGoes: false,
    });
    expect(languageStart('languageFrUnder')).toEqual({
      open: true,
      locale: 'fr',
      doneUnder: true,
      lineGoes: false,
    });
    expect(languageStart(undefined)).toEqual({
      open: false,
      locale: null,
      doneUnder: false,
      lineGoes: false,
    });
    expect(languageStart('languageLineGoes')).toEqual({
      open: false,
      locale: 'en',
      doneUnder: false,
      lineGoes: true,
    });
    expect(LANGUAGE_STATES).toHaveLength(4);
  });

  it('takes the line away on a turn either way, and brings it back, only where the state asks (sc-203043)', () => {
    expect(lineShown(true, 'tabletPortrait', 'tabletPortrait')).toBe(true);
    expect(lineShown(true, 'tabletPortrait', 'tabletLandscape')).toBe(false);
    expect(lineShown(true, 'tabletLandscape', 'tabletPortrait')).toBe(false);
    expect(lineShown(false, 'tabletPortrait', 'tabletLandscape')).toBe(true);
  });
});
