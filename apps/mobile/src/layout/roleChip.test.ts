import { describe, expect, it } from 'vitest';

import { CHIP_PADDING, chipPieces, chipRoom, chipSize } from './roleChip.ts';

const UNBROKEN = 'Oluwaseunfunmilayoadeyemiokonkwocelebrationslondon';

describe('the Settings card’s chip keeps each word by sc-126524’s rule (sc-134573)', () => {
  it('ends a line only between words or right after a hyphen a word has', () => {
    expect(chipPieces('Owner · Adeyemi-Okonkwo Celebrations')).toEqual([
      { piece: 'Owner\u00a0·', endsWord: true },
      { piece: 'Adeyemi-', endsWord: false },
      { piece: 'Okonkwo', endsWord: true },
      { piece: 'Celebrations', endsWord: true },
    ]);
  });

  it('keeps a word said twice, and a narrow no-break space inside a word, as every label does', () => {
    expect(chipPieces('Owner · Events Events').map(({ piece }) => piece)).toEqual([
      'Owner\u00a0·',
      'Events',
      'Events',
    ]);
    expect(chipPieces('Owner · Lyon\u202fÉvénements').map(({ piece }) => piece)).toEqual([
      'Owner\u00a0·',
      'Lyon\u202fÉvénements',
    ]);
  });

  it('keeps a word with no hyphen as one piece, however long', () => {
    expect(chipPieces(`Owner · ${UNBROKEN}`).map(({ piece }) => piece)).toEqual([
      'Owner\u00a0·',
      UNBROKEN,
    ]);
  });

  it('draws at the Font size step’s own size when its widest piece fits', () => {
    expect(chipSize(19.5, 100, 200)).toBe(19.5);
  });

  it('steps down only as far as keeps the widest piece whole', () => {
    expect(chipSize(23.4, 200, 150)).toBe(17);
  });

  it('never draws under the default 13', () => {
    expect(chipSize(13, 400, 200)).toBe(13);
    expect(chipSize(23.4, 900, 200)).toBe(13);
  });
});

describe('the chip’s room is cut to whole pixels only where Android rounds (sc-134573)', () => {
  it('takes the card’s words less its padding on an iPhone', () => {
    expect(chipRoom(200.4, 'ios', 3)).toBe(200.4 - 2 * CHIP_PADDING);
  });

  it('cuts it to whole pixels, less one, on Android', () => {
    expect(chipRoom(200.4, 'android', 3)).toBe(Math.floor((200.4 - 2 * CHIP_PADDING) * 3 - 1) / 3);
  });
});
