import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../test-styles.ts';
import { type BandParts, bandIsTight, nameNeed } from './bandRoom.ts';

const PANEL = stylesheet(`${import.meta.dirname}/events`, 'assistantPanel.css');

function parts({
  room,
  overflow = 0,
  word,
  name = null,
}: {
  room: number;
  overflow?: number;
  word: number;
  name?: { shown: number; need: number } | null;
}): BandParts {
  return {
    row: { scrollWidth: 300 + overflow, clientWidth: 300 } as HTMLElement,
    room: { offsetWidth: room } as HTMLElement,
    button: { offsetHeight: 44 } as HTMLElement,
    word: { offsetWidth: word } as HTMLElement,
    name:
      name == null ? null : { shown: { clientWidth: name.shown } as HTMLElement, need: name.need },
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

describe('bandIsTight with the organisation’s name (sc-169519)', () => {
  it('keeps the word while the name still shows six characters and its ellipsis', () => {
    expect(
      bandIsTight(parts({ room: 120, word: 70, name: { shown: 60, need: 60 } }), false, 58),
    ).toBe(false);
  });

  it('drops the word before the name falls below six characters, though the tile still fits', () => {
    expect(
      bandIsTight(parts({ room: 100, word: 70, name: { shown: 59, need: 60 } }), false, 58),
    ).toBe(true);
  });

  it('brings the word back only where the name keeps its six characters with the word added back', () => {
    expect(
      bandIsTight(parts({ room: 200, word: 70, name: { shown: 60 + 83, need: 60 } }), true, 58),
    ).toBe(true);
    expect(
      bandIsTight(parts({ room: 200, word: 70, name: { shown: 60 + 84, need: 60 } }), true, 58),
    ).toBe(false);
  });
});

describe('nameNeed', () => {
  const measure = (text: string): number => text.length * 10;

  it('asks for the whole name when it is short', () => {
    expect(nameNeed('Ire', measure)).toBe(30);
  });

  it('asks for six characters, spaces counted, and the ellipsis when the name is long', () => {
    expect(nameNeed('Ire Events', measure)).toBe(measure('Ire Ev…'));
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
