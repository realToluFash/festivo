import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../test-styles.ts';
import { type BandParts, bandIsTight } from './bandRoom.ts';

const PANEL = stylesheet(`${import.meta.dirname}/events`, 'assistantPanel.css');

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

describe('the tight band’s styles (sc-3982)', () => {
  it('shrinks Assistant to the sparkle’s square, its word clipped rather than hidden so it is still named Assistant', () => {
    const pill = cssRule('.shell-band.is-tight .ap-button', PANEL);
    const word = cssRule('.shell-band.is-tight .ap-button-word', PANEL);

    expect(pill).toContain('width: var(--sizeHit);');
    expect(pill).toContain('overflow: hidden;');
    expect(word).toContain('clip-path: inset(50%);');
    expect(word).not.toContain('display: none');
    expect(word).not.toContain('visibility: hidden');
  });

  it('keeps the phone’s switcher at least a square wide beside it', () => {
    expect(cssRule('.shell-sidebar .org-switcher')).toContain('min-width: var(--sizeHit);');
  });
});
