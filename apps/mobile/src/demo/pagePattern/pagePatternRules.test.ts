import { describe, expect, it } from 'vitest';

import {
  DESTINATIONS,
  KEY_LINE,
  destinationHref,
  destinationOf,
  groupsSideBySide,
  menuOpenOf,
  opensSentence,
  patternStateOf,
  settingWord,
} from './pagePatternRules.ts';
import { PAGE_PATTERN_BOARDS } from './PagePatternBoards.ts';

describe('the shared page pattern', () => {
  it('reads its state and menu from the route', () => {
    expect(patternStateOf('sparse')).toBe('sparse');
    expect(patternStateOf('empty')).toBe('empty');
    expect(patternStateOf('nope')).toBe('populated');
    expect(patternStateOf(undefined)).toBe('populated');
    expect(menuOpenOf('open')).toBe(true);
    expect(menuOpenOf(undefined)).toBe(false);
  });

  it('puts the two groups side by side only on an iPad, and only when populated', () => {
    expect(groupsSideBySide('phone', 'populated')).toBe(false);
    expect(groupsSideBySide('tabletPortrait', 'populated')).toBe(true);
    expect(groupsSideBySide('tabletLandscape', 'populated')).toBe(true);
    expect(groupsSideBySide('tabletPortrait', 'sparse')).toBe(false);
    expect(groupsSideBySide('tabletLandscape', 'empty')).toBe(false);
  });

  it('names what was tapped on its destination', () => {
    expect(destinationOf('tile-venue')).toBe('tile-venue');
    expect(destinationOf('hasOwnProperty')).toBeNull();
    expect(destinationOf(undefined)).toBeNull();
    expect(destinationHref('menu-edit')).toBe('/demo/page-pattern-to?what=menu-edit');
    expect(opensSentence('row-guests')).toBe(
      'In a screen built on this pattern, the Guest list row opens its own page.',
    );
  });

  it('says the switch’s setting in a word', () => {
    expect(settingWord(true)).toBe('On');
    expect(settingWord(false)).toBe('Off');
  });

  it('writes no em dash', () => {
    const words = [
      KEY_LINE,
      ...Object.values(DESTINATIONS).flatMap((to) => [to.title, to.thing]),
      ...PAGE_PATTERN_BOARDS.flatMap((board) => [board.title, board.what]),
    ];
    expect(words.filter((word) => word.includes('—'))).toEqual([]);
  });

  it('links every state from the demo’s list', () => {
    expect(PAGE_PATTERN_BOARDS.map((board) => board.href)).toEqual([
      '/demo/page-pattern?state=populated',
      '/demo/page-pattern?state=sparse',
      '/demo/page-pattern?state=empty',
      '/demo/page-pattern?state=populated&menu=open',
    ]);
  });
});
