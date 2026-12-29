import { describe, expect, it } from 'vitest';

import { buttonRoom, drawnAsOf, languageOf, noticeRoom, stateOf } from './noticeButtonSizeRules.ts';

// The iPhone SE's sheet is 375 less 20 to each side.
const SHEET = 335;

describe('the words’ room', () => {
  it('takes the notice’s padding and edge from the sheet', () => {
    expect(noticeRoom(SHEET)).toBe(309);
  });

  it('takes the button’s sides from the sheet', () => {
    expect(buttonRoom(SHEET)).toBe(295);
  });

  it('is none before the sheet is laid out', () => {
    expect(noticeRoom(0)).toBe(0);
    expect(buttonRoom(0)).toBe(0);
  });
});

describe('the route', () => {
  it('opens each state, language and drawing it names', () => {
    expect(stateOf('unconfirmed')).toBe('unconfirmed');
    expect(languageOf('fr')).toBe('fr');
    expect(drawnAsOf('app')).toBe('app');
  });

  it('opens the saved state in English, as proposed, when it names none', () => {
    expect(stateOf(undefined)).toBe('saved');
    expect(languageOf('de')).toBe('en');
    expect(drawnAsOf(undefined)).toBe('proposed');
  });
});
