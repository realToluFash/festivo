import { describe, expect, it } from 'vitest';

import { cardNamePt, nameHeight, nameLines, nameRoom } from './cardName.ts';
import { CARD_CJK_NAME, CARD_HANGUL_NAME, CARD_WORDS_NAME, LONG_TABLE_NAME } from './paperEvent.ts';

describe('a table card name’s size (sc-134110)', () => {
  it('takes 30 characters in each sample', () => {
    for (const name of [CARD_CJK_NAME, CARD_HANGUL_NAME, CARD_WORDS_NAME, LONG_TABLE_NAME]) {
      expect(Array.from(name)).toHaveLength(30);
    }
  });

  it('leaves each half room clear of the made line', () => {
    expect(nameRoom('A4')).toBeCloseTo(357.7, 1);
    expect(nameRoom('Letter')).toBeCloseTo(332.8, 1);
    expect(nameRoom('A4', 3)).toBeCloseTo(295.3, 1);
  });

  it('sets 30 Chinese characters in five lines at 72 pt, 423 pt as measured, 410.4 pt of it letters', () => {
    expect(nameLines(CARD_CJK_NAME, 72, 538.6)).toBe(5);
    expect(nameHeight(CARD_CJK_NAME, 72, 'A4')).toBeCloseTo(423 - 72 * 0.175, 1);
  });

  it.each([
    ['30 Chinese characters', CARD_CJK_NAME, 64, 64],
    ['30 Korean characters', CARD_HANGUL_NAME, 72, 72],
    ['29 Chinese characters', CARD_CJK_NAME.slice(0, 29), 64, 64],
    ['28 Chinese characters', CARD_CJK_NAME.slice(0, 28), 72, 72],
    ['14 Chinese characters', CARD_CJK_NAME.slice(0, 14), 99, 99],
    ['The bride’s university friends', CARD_WORDS_NAME, 72, 72],
    ['a 30-character word', LONG_TABLE_NAME, 72, 72],
    ['Top table', 'Top table', 99, 99],
    ['Table 2', 'Table 2', 99, 99],
  ])('prints %s at %i pt on A4 and %i pt on Letter', (_, name, a4, letter) => {
    expect(cardNamePt(name, 'A4')).toBe(a4);
    expect(cardNamePt(name, 'Letter')).toBe(letter);
  });

  it('keeps a 30-character word at 72 pt above a three-line made line', () => {
    expect(cardNamePt(LONG_TABLE_NAME, 'A4', 3)).toBe(72);
    expect(cardNamePt(LONG_TABLE_NAME, 'Letter', 3)).toBe(72);
  });

  it('sets 30 Korean characters in four lines of eight at 72 pt, 7 pt clear on Letter', () => {
    expect(nameLines(CARD_HANGUL_NAME, 72, 538.6)).toBe(4);
    expect(nameLines(CARD_HANGUL_NAME, 72, 555.3)).toBe(4);
    expect(nameRoom('Letter') - nameHeight(CARD_HANGUL_NAME, 72, 'Letter')).toBeCloseTo(7, 0);
  });

  it('steps 30 Korean characters down above a three-line made line, to 64 pt on A4 and 56 pt on Letter', () => {
    expect(cardNamePt(CARD_HANGUL_NAME, 'A4', 3)).toBe(64);
    expect(cardNamePt(CARD_HANGUL_NAME, 'Letter', 3)).toBe(56);
  });

  it('never goes below 48 pt', () => {
    expect(cardNamePt('新'.repeat(90), 'Letter')).toBe(48);
  });
});
