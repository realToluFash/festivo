import { describe, expect, it } from 'vitest';

import { TAB_BAR_BORDER, tabBarFit } from '../../components/bodyEdges.ts';

import { BARS_AND_TABS_BOARDS } from './BarsAndTabsBoards.ts';
import { tabFoot } from '../tabFoot.ts';
import {
  CUE,
  CUE_NAMES,
  LANGUAGES,
  type Strip,
  STATES,
  TAB_BAR_INSET,
  backdropShown,
  clearsHomeIndicator,
  cuesAt,
  highlightRadius,
  languageOf,
  maxOffset,
  overflows,
  pageToward,
  partlyShown,
  restNear,
  restOffsets,
  stateOf,
} from './barsAndTabsRules.ts';

const strip = (widths: readonly number[], shown: number): Strip => {
  let at = 0;
  const spans = widths.map((width) => {
    const span = [at, at + width] as const;
    at += width;
    return span;
  });

  return { spans, shown, content: at };
};

const wide = strip([100, 100, 100, 100, 100, 100], 350);

describe('bars and tabs demo (sc-190505)', () => {
  it('opens each state its board links to, and the top for anything else', () => {
    for (const { key } of STATES) expect(stateOf(key)).toBe(key);
    expect(stateOf('nonsense')).toBe('top');
    expect(languageOf('pt')).toBe('pt');
    expect(languageOf(undefined)).toBe('en');
    expect(BARS_AND_TABS_BOARDS.map(({ href }) => stateOf(href.split('=')[1]))).toEqual(
      STATES.map(({ key }) => key),
    );
  });

  it('shows the top bar’s backdrop only once content has moved under it', () => {
    expect(backdropShown(0)).toBe(false);
    expect(backdropShown(1)).toBe(true);
  });

  it('curves the highlight with the bar and keeps the bar above the home indicator', () => {
    expect(highlightRadius(64, 1, 4)).toBe(27);
    for (const width of [320, 390]) {
      const drawn = { ...tabBarFit(width, { left: 0, right: 0 }), ...TAB_BAR_INSET };
      expect(drawn.paddingVertical).toBe(4);
      expect(drawn.paddingHorizontal).toBe(4);
      expect(64 - 2 * TAB_BAR_BORDER - 2 * drawn.paddingVertical).toBe(
        2 * highlightRadius(64, 1, 4),
      );
    }
    expect(tabFoot(34)).toBe(20);
    expect(tabFoot(0)).toBe(12);
    expect(clearsHomeIndicator(tabFoot(34))).toBe(true);
  });

  it('names both cues in the row’s own language', () => {
    const names = LANGUAGES.flatMap(({ key }) => Object.values(CUE_NAMES[key]));
    expect(new Set(names).size).toBe(2 * LANGUAGES.length);
    expect(CUE_NAMES.fr.end).toBe('Afficher les onglets suivants');
  });

  it('shows no cue when the row fits', () => {
    const fits = strip([100, 100], 350);
    expect(overflows(fits)).toBe(false);
    expect(cuesAt(fits, 0)).toEqual({ start: false, end: false });
    expect(partlyShown(fits, 0)).toEqual([]);
  });

  it('cues the end at the start, both in the middle, and the start at the end', () => {
    expect(maxOffset(wide)).toBe(250);
    expect(cuesAt(wide, 0)).toEqual({ start: false, end: true });
    expect(cuesAt(wide, 100)).toEqual({ start: true, end: true });
    expect(cuesAt(wide, 250)).toEqual({ start: true, end: false });
  });

  it('fades every tab the cues cut, so no label shows cut at rest', () => {
    expect(partlyShown(wide, 0)).toEqual([3]);
    expect(partlyShown(wide, 250)).toEqual([2]);
  });

  it('rests at the start, the end, or a tab starting just inside the leading cue', () => {
    expect(restOffsets(wide)).toEqual([0, 100 - CUE, 200 - CUE, 250]);
    expect(restNear(wide, 70)).toBe(100 - CUE);
    expect(restNear(wide, 240)).toBe(250);
  });

  it('moves a cue’s press toward the tabs it hid, and back again', () => {
    const forward = pageToward(wide, 0, 'end');
    expect(forward).toBeGreaterThan(0);
    expect(partlyShown(wide, forward)).not.toContain(3);
    let back = 250;
    for (let press = 0; press < 3; press += 1) back = pageToward(wide, back, 'start');
    expect(back).toBe(0);
    expect(cuesAt(wide, back)).toEqual({ start: false, end: true });
  });
});
