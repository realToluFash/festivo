import { describe, expect, it } from 'vitest';

import { NAME_MIN, nameColumnMin, namePieces } from './nameColumn.ts';

describe('a Next row’s name column keeps each word whole beside its control (sc-125245)', () => {
  it('is never narrower than 128 dp, so a short name keeps its room', () => {
    expect(nameColumnMin(260, [40, 72])).toBe(NAME_MIN);
  });

  it('is as wide as its widest word, so the control wraps under rather than the word breaking', () => {
    expect(nameColumnMin(260, [74, 171])).toBe(171);
  });

  it('is never wider than its row, where one word is wider than the row itself', () => {
    expect(nameColumnMin(240, [252])).toBe(240);
  });

  it('holds NAME_MIN until its row has been laid out', () => {
    expect(nameColumnMin(0, [252])).toBe(NAME_MIN);
  });
});

describe('the words a name column keeps whole (sc-125245)', () => {
  it('splits after a hyphen on iOS, which breaks the line there', () => {
    expect(namePieces('Oluwaseun Adeyemi-Okonkwo', 'ios')).toEqual([
      'Oluwaseun',
      'Adeyemi-',
      'Okonkwo',
    ]);
  });

  it('measures a hyphenated word whole on Android, which may decline the break after its hyphen', () => {
    expect(namePieces('Oluwaseun Adeyemi-Okonkwo', 'android')).toEqual([
      'Oluwaseun',
      'Adeyemi-Okonkwo',
    ]);
  });
});
