import { describe, expect, it } from 'vitest';

import { barIsTight } from './phoneBar.ts';

function parts({
  room,
  overflow = 0,
  word,
}: {
  room: number;
  overflow?: number;
  word: number;
}): Parameters<typeof barIsTight>[0] {
  return {
    row: { scrollWidth: 300 + overflow, clientWidth: 300 } as HTMLElement,
    room: { offsetWidth: room } as HTMLElement,
    button: { offsetHeight: 44 } as HTMLElement,
    word: { offsetWidth: word } as HTMLElement,
  };
}

describe('barIsTight', () => {
  it('keeps the word while the switcher still has its square', () => {
    expect(barIsTight(parts({ room: 44, word: 70 }), false, 58)).toBe(false);
  });

  it('drops the word once the switcher is squeezed below its square', () => {
    expect(barIsTight(parts({ room: 18, word: 70 }), false, 58)).toBe(true);
  });

  it('drops the word when the switcher holds its square but the bar overflows', () => {
    expect(barIsTight(parts({ room: 44, overflow: 6, word: 70 }), false, 58)).toBe(true);
  });

  it('brings the word back only when the switcher can give up the room it takes', () => {
    expect(barIsTight(parts({ room: 44 + 83, word: 70 }), true, 58)).toBe(true);
    expect(barIsTight(parts({ room: 44 + 84, word: 70 }), true, 58)).toBe(false);
  });

  it('measures a longer word as needing more room', () => {
    expect(barIsTight(parts({ room: 44 + 84, word: 74 }), true, 58)).toBe(true);
  });
});
