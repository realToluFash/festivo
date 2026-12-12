import { describe, expect, it } from 'vitest';

import {
  BELL_LANGUAGES,
  BESIDE_GAP,
  EMPTY_SENTENCE,
  emptyStart,
  MARK_ALL,
  markAllSize,
  markAllStart,
  markAllUnder,
  PHONE_TITLE,
  phoneBack,
  phoneTitleSize,
  pillWidth,
  SETTINGS_LINK,
  settingsStart,
} from './bellSizeRules.ts';

const DEFAULT = 1;
const SEVENTH = 1.353;
const AX2 = 2.143;
const AX5 = 3.571;
// The panel's 380 less its 16 on each side.
const ROOM = 348;

describe('the iPad bell panel’s top at the accessibility sizes (sc-92580)', () => {
  it('grows Mark all read as main does, with no cap', () => {
    expect(markAllStart(DEFAULT)).toBe(MARK_ALL);
    expect(markAllStart(AX2)).toBeCloseTo(MARK_ALL * AX2);
  });

  it('steps Mark all read down only for its widest word, never under 15', () => {
    expect(markAllSize(AX5, 170, ROOM)).toBeCloseTo(MARK_ALL * AX5);
    expect(markAllSize(AX5, 5000, ROOM)).toBe(MARK_ALL);
  });

  it('never steps Mark all read below AX1, where main draws it', () => {
    expect(markAllSize(SEVENTH, 5000, ROOM)).toBeCloseTo(MARK_ALL * SEVENTH);
  });

  it('keeps Mark all read beside the heading only where both fit whole on one row', () => {
    expect(markAllUnder({ room: ROOM, heading: 120, markAll: 100 })).toBe(false);
    expect(markAllUnder({ room: ROOM, heading: 200, markAll: ROOM - 200 - BESIDE_GAP })).toBe(
      false,
    );
    expect(markAllUnder({ room: ROOM, heading: 200, markAll: ROOM - 200 - BESIDE_GAP + 1 })).toBe(
      true,
    );
  });

  it('decides nothing until all three are measured', () => {
    expect(markAllUnder({ room: 0, heading: 300, markAll: 300 })).toBe(false);
    expect(markAllUnder({ room: ROOM, heading: 0, markAll: 300 })).toBe(false);
  });

  it('draws all four languages', () => {
    expect(BELL_LANGUAGES.map((one) => one.key)).toEqual(['en', 'es', 'fr', 'pt']);
  });
});

describe('the phone bell screen’s title at the accessibility sizes (sc-92959)', () => {
  // The page's 402 less its 24 on each side.
  const PAGE = 354;

  it('draws as main below AX1, however wide its word', () => {
    expect(phoneTitleSize(DEFAULT, 5000, PAGE)).toBe(PHONE_TITLE);
    expect(phoneTitleSize(SEVENTH, 5000, PAGE)).toBeCloseTo(PHONE_TITLE * SEVENTH);
  });

  it('grows with no cap while its word fits', () => {
    expect(phoneTitleSize(AX2, 300, PAGE)).toBeCloseTo(PHONE_TITLE * AX2);
  });

  it('steps down only until its word fits, never under 30', () => {
    const start = PHONE_TITLE * AX5;
    const drawn = phoneTitleSize(AX5, 500, PAGE);

    expect((500 * drawn) / start).toBeLessThanOrEqual(PAGE);
    expect((500 * (drawn + 1)) / start).toBeGreaterThan(PAGE);
    expect(phoneTitleSize(AX5, 50000, PAGE)).toBe(PHONE_TITLE);
  });
});

describe('the bell’s empty sentence and settings link start where main draws them (sc-94028)', () => {
  it('grow as main does, with no cap', () => {
    expect(emptyStart(DEFAULT)).toBe(EMPTY_SENTENCE);
    expect(emptyStart(AX5)).toBeCloseTo(EMPTY_SENTENCE * AX5);
    expect(settingsStart(DEFAULT)).toBe(SETTINGS_LINK);
    expect(settingsStart(AX5)).toBeCloseTo(SETTINGS_LINK * AX5);
  });
});

describe('the iPhone bell screen’s Back and Mark all read at the accessibility sizes (sc-107962)', () => {
  it('grows Back with the text, never larger than the title as drawn nor under 15', () => {
    expect(phoneBack(DEFAULT, PHONE_TITLE).full).toBe(15);
    expect(phoneBack(AX2, 64).full).toBeCloseTo(15 * AX2);
    expect(phoneBack(AX5, 45).full).toBe(45);
    expect(phoneBack(AX5, 10).full).toBe(15);
  });

  it('lays Back’s pill out as its sides, its ‹ and its word at the size drawn', () => {
    const back = phoneBack(AX5, 45);

    expect(pillWidth(back, 150, 45)).toBeCloseTo(back.sides + 54 + 150);
    expect(pillWidth(back, 150, 30)).toBeCloseTo(back.sides + 36 + 100);
  });

  it('moves Mark all read under the title where the two cannot each be whole on one row', () => {
    expect(markAllUnder({ room: 354, heading: 110, markAll: 120 })).toBe(false);
    expect(markAllUnder({ room: 354, heading: 270, markAll: 600 })).toBe(true);
  });
});
