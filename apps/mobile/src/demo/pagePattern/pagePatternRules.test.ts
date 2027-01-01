import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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
import { actionsMenuWidth, factsAcross } from './pagePatternFit.ts';
import { PAGE_PATTERN_BOARDS } from './PagePatternBoards.ts';

const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

function part(name: string, from: string): string {
  const [, body] = source(name).split(`export function ${from}(`);
  if (body == null) throw new Error(`${name} has no ${from}.`);

  return body.split('\n}\n')[0] ?? '';
}

describe('the shared page pattern', () => {
  it('draws its title in whole words, with the page capped under it and the back button held (sc-190512)', () => {
    const header = part('PagePatternParts.tsx', 'PageHeader');
    const bar = part('PagePatternParts.tsx', 'PageTopBar');
    const page = part('PagePatternScreen.tsx', 'PatternPage');

    expect(header).toMatch(/<BodyTitle size=\{type\.size\}[^>]*>\s*\{title\}\s*<\/BodyTitle>/);
    expect(source('PagePatternParts.tsx')).toContain('const BAR_GROWS_TO = 1.2;');
    expect(bar).toMatch(/maxFontSizeMultiplier=\{BAR_GROWS_TO\}\s*>\s*\{back\}/);
    expect(page).toContain('<PageTitleDrawn.Provider value={title.onDrawn}>');
    expect(page).toContain(
      '<TitleCap.Provider value={title.cap}>{children(side, tablet)}</TitleCap.Provider>',
    );
  });

  it('gives a manage row’s line all the lines it needs (sc-190512)', () => {
    const row = part('../overviewHome/OverviewHomeParts.tsx', 'ManageRow');

    expect(row).toMatch(/>\s*\{line\}\s*<\/Text>/);
    expect(row).not.toContain('numberOfLines');
  });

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

  it('stands the key facts side by side only while each longest word fits whole (PP-02)', () => {
    expect(factsAcross(335, [71, 71, 118], 12)).toBe(true);
    expect(factsAcross(335, [120, 125, 210], 12)).toBe(false);
    expect(factsAcross(284, [80, 80, 100], 12)).toBe(true);
    expect(factsAcross(283, [80, 80, 100], 12)).toBe(false);
  });

  it('widens the actions menu for a word larger text makes longer, never past the window (PP-05)', () => {
    const labels = ['Edit', 'Share', 'Duplicate'];

    expect(actionsMenuWidth(labels, 1, 375)).toBe(264);
    expect(actionsMenuWidth(labels, 3.1, 375)).toBeGreaterThan(300);
    expect(actionsMenuWidth(labels, 3.1, 375)).toBeLessThanOrEqual(343);
    expect(actionsMenuWidth(labels, 3.1, 320)).toBe(288);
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
