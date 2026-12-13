import { describe, expect, it } from 'vitest';

import { type BandParts, bandIsTight } from './bandRoom.ts';

function parts({
  room,
  overflow = 0,
  word,
}: {
  room: number;
  overflow?: number;
  word: number;
}): BandParts {
  return {
    row: { scrollWidth: 300 + overflow, clientWidth: 300 } as HTMLElement,
    room: { offsetWidth: room } as HTMLElement,
    button: { offsetHeight: 44 } as HTMLElement,
    word: { offsetWidth: word } as HTMLElement,
  };
}

describe('bandIsTight', () => {
  it('keeps the word while the switcher still has its square', () => {
    expect(bandIsTight(parts({ room: 44, word: 70 }), false, 58)).toBe(false);
  });

  it('drops the word once the switcher is squeezed below its square', () => {
    expect(bandIsTight(parts({ room: 18, word: 70 }), false, 58)).toBe(true);
  });

  it('drops the word when the switcher holds its square but the bar overflows', () => {
    expect(bandIsTight(parts({ room: 44, overflow: 6, word: 70 }), false, 58)).toBe(true);
  });

  it('brings the word back only when the switcher can give up the room it takes', () => {
    expect(bandIsTight(parts({ room: 44 + 83, word: 70 }), true, 58)).toBe(true);
    expect(bandIsTight(parts({ room: 44 + 84, word: 70 }), true, 58)).toBe(false);
  });

  it('measures a longer word as needing more room', () => {
    expect(bandIsTight(parts({ room: 44 + 84, word: 74 }), true, 58)).toBe(true);
  });
});
