import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../test-styles.ts';
import { type BandRoom, type BandSteps, nameNeed, nextSteps, stepWanted } from './bandRoom.ts';

const PANEL = stylesheet(`${import.meta.dirname}/events`, 'assistantPanel.css');

const room = (at: number, frees = 0, whole = 69): BandRoom => ({
  room: at,
  need: 62,
  whole,
  frees,
});

describe('nextSteps (sc-169519)', () => {
  it('takes the steps one at a time, in order, while the name is short of six characters', () => {
    expect(nextSteps(0, room(9, 70), [])).toBe(1);
    expect(nextSteps(1, room(30, 42), [70])).toBe(2);
    expect(nextSteps(2, room(50, 25), [70, 42])).toBe(3);
    expect(nextSteps(3, room(55), [70, 42, 25])).toBe(3);
  });

  it('gives them back in reverse order, each where putting it back still shows the name whole with 2 px to spare', () => {
    expect(nextSteps(3, room(71 + 25), [70, 42, 25])).toBe(2);
    expect(nextSteps(3, room(70 + 25), [70, 42, 25])).toBe(3);
    expect(nextSteps(2, room(71 + 42), [70, 42])).toBe(1);
    expect(nextSteps(1, room(71 + 70), [70])).toBe(0);
  });

  it('starts at Menu’s word when the bar has no Assistant', () => {
    expect(nextSteps(1, room(90, 42), [], 1)).toBe(1);
    expect(nextSteps(1, room(30, 42), [], 1)).toBe(2);
  });

  it('gives back the mark and Menu’s word without going below the floor', () => {
    const withMark = nextSteps(3, room(150), [0, 42, 25], 1);
    expect(withMark).toBe(2);

    const withMenuWord = nextSteps(withMark, room(125, 25), [0, 42], 1);
    expect(withMenuWord).toBe(1);
    expect(nextSteps(withMenuWord, room(83, 42), [], 1)).toBe(1);
  });

  it('keeps a step whose put-back reads 1 px roomier than where it was taken, as rounding on a 2x screen gives', () => {
    expect(nextSteps(0, room(68, 42), [])).toBe(1);
    expect(nextSteps(1, room(111, 0), [42])).toBe(1);
  });

  it('settles at each width, giving each step back no more than 2 px wider than it was taken', () => {
    const FREES = [70, 42, 25];
    const settle = (bare: number, from: BandSteps): BandSteps => {
      let steps = from;

      for (;;) {
        const taken = FREES.slice(0, steps);
        const at = bare + taken.reduce((sum, each) => sum + each, 0);
        const next = nextSteps(steps, room(at, FREES[steps] ?? 0), taken);

        if (next === steps) return steps;
        steps = next;
      }
    };
    const narrowing: BandSteps[] = [];
    const widening: BandSteps[] = [];
    let steps: BandSteps = 0;

    for (let bare = 120; bare >= -80; bare -= 1) narrowing.push((steps = settle(bare, steps)));
    for (let bare = -80; bare <= 120; bare += 1) widening.unshift((steps = settle(bare, steps)));

    const changes = (seen: BandSteps[]): number[] =>
      seen.flatMap((each, at) => (at > 0 && each !== seen[at - 1] ? [at] : []));
    const taken = changes(narrowing);
    const given = changes(widening);

    expect(given).toHaveLength(3);
    given.forEach((at, index) => expect(taken[index]! - at).toBeGreaterThanOrEqual(0));
    given.forEach((at, index) => expect(taken[index]! - at).toBeLessThanOrEqual(2));
    expect(narrowing.every((each, at) => at === 0 || each >= narrowing[at - 1]!)).toBe(true);
    expect(new Set(narrowing)).toEqual(new Set([0, 1, 2, 3]));
  });

  it.each([
    ['Assistant’s word', 0, [] as number[], 70],
    ['Menu’s word', 1, [70], 42],
    ['the up-down mark', 2, [70, 42], 25],
  ] as const)(
    'takes %s for a name cut with its six characters where taking it shows the name whole, and not where it does not',
    (_, steps, freed, frees) => {
      expect(nextSteps(steps, room(64, frees, 64 + frees), freed)).toBe(steps + 1);
      expect(nextSteps(steps, room(64, frees, 65 + frees), freed)).toBe(steps);
    },
  );

  it('keeps every word and the mark where the whole name fits', () => {
    expect(nextSteps(0, room(69, 70), [])).toBe(0);
  });
});

describe('stepWanted', () => {
  it('wants a step for a name short of six characters, even one it cannot show whole', () => {
    expect(stepWanted(61, 0, 62, 200)).toBe(true);
  });

  it('wants no step for a cut name it would leave cut', () => {
    expect(stepWanted(62, 10, 62, 200)).toBe(false);
  });
});

describe('nameNeed', () => {
  const measure = (text: string): number => text.length * 10;

  it('asks for the whole name when it is short', () => {
    expect(nameNeed('Ire', measure)).toEqual({ need: 30, whole: 30 });
  });

  it('asks for six characters, spaces counted, and the ellipsis when the name is long', () => {
    expect(nameNeed('Ire Events', measure)).toEqual({ need: measure('Ire Ev…'), whole: 100 });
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

  it('shrinks Menu to its icon’s square, its word clipped so it is still named Menu, and hides only the switcher’s mark (sc-169519)', () => {
    const pill = cssRule('.shell-sidebar.is-menu-icon .shell-menu-button');
    const word = cssRule('.shell-sidebar.is-menu-icon .shell-menu-word');

    expect(pill).toContain('width: var(--sizeHit);');
    expect(word).toContain('clip-path: inset(50%);');
    expect(word).not.toContain('display: none');
    expect(cssRule('.shell-sidebar.is-markless .sw-opener > svg')).toContain('display: none;');
  });

  it('keeps the phone’s switcher at least a square wide beside it', () => {
    expect(cssRule('.shell-sidebar .org-switcher')).toContain('min-width: var(--sizeHit);');
  });
});
