import { describe, expect, it } from 'vitest';

import type { BandRoom } from '../routes/app/bandRoom.ts';
import { cssRule, stylesheet } from '../test-styles.ts';
import { nextBarSteps } from './phoneBar.ts';

const PHONE = stylesheet(import.meta.dirname, 'phone.css');
const PANEL = stylesheet(import.meta.dirname, 'assistantPanel.css');

/** "Ire Events" in the bar's name: 76 px whole, 52 px as "Ire Ev…". */
function now(room: number, frees: number): BandRoom {
  return { room, need: 52, whole: 76, frees };
}

describe('nextBarSteps (sc-171004)', () => {
  it('takes Assistant’s word first where the name is short of six characters', () => {
    expect(nextBarSteps(0, now(30, 76), [], 0)).toBe(1);
  });

  it('keeps every word where the name shows whole', () => {
    expect(nextBarSteps(0, now(80, 76), [], 0)).toBe(0);
  });

  it('takes Assistant’s word where that shows a cut name whole', () => {
    expect(nextBarSteps(0, now(60, 30), [], 0)).toBe(1);
  });

  it('starts a bar with no Assistant at Menu’s word, and keeps it where the name fits', () => {
    expect(nextBarSteps(1, now(80, 42), [0], 1)).toBe(1);
  });

  it('gives a bar with no Assistant Menu’s word next, never going back past its start', () => {
    expect(nextBarSteps(1, now(30, 42), [0], 1)).toBe(2);
  });

  it('takes the mark only after Menu’s word', () => {
    expect(nextBarSteps(2, now(40, 27), [0, 42], 1)).toBe(3);
  });

  it('gives the mark back first, where putting it back still shows the name whole', () => {
    expect(nextBarSteps(3, now(76 + 27 + 4, 0), [0, 42, 27], 1)).toBe(2);
  });

  it('keeps a step where giving it back would cut the name again', () => {
    expect(nextBarSteps(3, now(90, 0), [0, 42, 27], 1)).toBe(3);
  });
});

describe('the bar’s steps’ styles (sc-171004)', () => {
  it('shrinks Assistant to the sparkle’s square, its word clipped rather than hidden so it is still named Assistant', () => {
    const pill = cssRule('.dp-bar .today-side:has(> .dp-menu.is-tight) .ap-button', PANEL);
    const word = cssRule('.dp-bar .today-side:has(> .dp-menu.is-tight) .ap-button-word', PANEL);

    expect(pill).toContain('width: var(--sizeHit);');
    expect(pill).toContain('overflow: hidden;');
    expect(word).toContain('clip-path: inset(50%);');
    expect(word).not.toContain('display: none');
    expect(word).not.toContain('visibility: hidden');
  });

  it('shrinks Menu to its icon’s square, its word clipped so it is still named Menu, and hides only the switcher’s mark', () => {
    const pill = cssRule(':is(.dp-bar, .dp-fit) .dp-menu.is-icon', PHONE);
    const word = cssRule(':is(.dp-bar, .dp-fit) .dp-menu.is-icon .dp-menu-word', PHONE);
    const mark = cssRule(
      ':is(.dp-bar, .dp-fit) .today-side:has(> .dp-menu.is-markless) > .sw .sw-opener > svg',
      PHONE,
    );

    expect(pill).toContain('width: var(--sizeHit);');
    expect(pill).toContain('overflow: hidden;');
    expect(word).toContain('clip-path: inset(50%);');
    expect(word).not.toContain('display: none');
    expect(word).not.toContain('visibility: hidden');
    expect(mark).toContain('display: none;');
  });

  it('keeps the switcher at least a square wide beside them', () => {
    expect(cssRule(':is(.dp-bar, .dp-fit) .today-side > .sw', PHONE)).toContain(
      'min-width: var(--sizeHit);',
    );
  });
});
