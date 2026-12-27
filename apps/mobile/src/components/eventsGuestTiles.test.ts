import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventsScreen.tsx'), 'utf8');
const home = readFileSync(join('src', 'components', 'EventsHome.tsx'), 'utf8');

describe("Events' two tiles (sc-23284)", () => {
  it('sit above Search on the home and on results, and not on a first run', () => {
    expect(screen).toContain("const showsSearch = load.kind === 'loaded' && !hasNoEvents(load);");
    expect(screen).toMatch(
      /<Arrived style=\{styles\.stack\}>\s*\{showsSearch \? \(\s*<>\s*\{tiles\}\s*\{searchRow\(results == null && searchOff\)\}\s*<\/>\s*\) : \(\s*<EventsFirstRun/u,
    );
    expect(screen).toMatch(
      /const anchoredRows =\s*reads && load.kind === 'loaded' && showsSearch \? \(\s*<Arrived style=\{styles\.afterSearch\}>\s*\{results \?\? \(\s*<EventsHome/u,
    );
    expect(screen).toMatch(
      /<ListAndPage\b[^]*?list=\{\s*<>\s*\{wayIn\}\s*\{list\}\s*<\/>\s*\}[^]*?offlineAnchoredRows=\{anchoredRows\}/u,
    );
  });

  it('uses the list gap around loaded Search (sc-200699)', () => {
    expect(screen).toContain('stack: { gap: LIST_GAP }');
    expect(screen).toContain('afterSearch: { marginTop: LIST_GAP }');
  });

  it('count every unfinished event the organisation loaded, whatever the tab or search', () => {
    expect(home).toMatch(/counted: shown\(load\.unfinished\)/u);
    expect(home).toMatch(/const tiles = guestTilesOf\(counted\);/u);
  });

  it('are not drawn for a reader who sees the guests of none of the events', () => {
    expect(home).toMatch(
      /const \{ counted \} = useEventsHome\(load\);\s*if \(!counted\.some\(\(event\) => event\.guests != null\)\) return null;/u,
    );
  });

  it('are toggles read with their name, figure, line and what they show', () => {
    expect(home).toMatch(
      /accessibilityRole="togglebutton"\s*accessibilityState=\{\{ checked: on \}\}/u,
    );
    expect(home).toMatch(
      /t\(TILE_WORDS\[one\.id\]\.reads, \{\s*figure: one\.figure,\s*line: one\.line,?\s*\}\)/u,
    );
  });

  it('show the chosen tile’s events in the tabs’ place, of every event the tiles count, with Clear', () => {
    expect(home).toMatch(
      /if \(tile != null\) \{\s*const tileEvents = eventsOfTile\(tile, tabs\.upcoming\);/u,
    );
    expect(home).toMatch(/const tiles = guestTilesOf\(counted\);[^]*total: tiles\.events/u);
    expect(home).toMatch(/label=\{t\('eventsScreen\.tileClear'\)\}\s*onPress=\{onClearTile\}/u);
  });

  it('say why in the list’s place when the chosen tile shows no event, under the line and Clear (sc-124053)', () => {
    expect(home).toMatch(/const none = tileNoneOf\(tile, tileEvents\.length, tiles\.invited\);/u);
    expect(home).toMatch(
      /onPress=\{onClearTile\}[^]*\{none != null \? \(\s*<EmptyNote\s*title=\{t\(TILE_NONE\[none\]\.title\)\}\s*line=\{t\(TILE_NONE\[none\]\.line\)\}/u,
    );
  });

  it('keeps the chosen tile inside the organisation-scoped screen', () => {
    expect(screen).toMatch(
      /<EventsForOrganisation\s+key=\{read\.key\}[\s\S]*?function EventsForOrganisation[\s\S]*?const \[tile, setTile\] = useState<GuestTile \| null>\(null\);/u,
    );
  });

  it('keep the tick’s room beside the name, chosen or not, so a tap never moves a word (sc-131078)', () => {
    expect(home).toMatch(/style=\{!on && styles\.tickKept\}/u);
    expect(home).toMatch(/tickKept: \{ opacity: 0 \}/u);
    expect(home).not.toMatch(/\{on && <Glyph name="tick"/u);
  });

  it('stand one above the other from the accessibility sizes once a word would not fit side by side (sc-131078)', () => {
    expect(home).toMatch(/const stacked =\s*grown &&\s*ready &&\s*tilesStacked\(/u);
    expect(home).toMatch(/styles\.tiles, stacked && styles\.tilesStacked/u);
    expect(home).toMatch(/const inTile = tileRoom\(tileWidth\(room, stacked\)\);/u);
  });

  it('step a label down alone where a word still does not fit, as drawn on Android, from the accessibility sizes only (sc-131078)', () => {
    const words = home.slice(home.indexOf('function TileWords('));

    expect(words).toMatch(/if \(!grown\)[\s\S]*?<Text\b/u);
    expect(words).toMatch(/<CappedWholeWords[\s\S]*?room=\{room\}\s*breakAfterHyphens/u);
    expect(home).toMatch(/room=\{inTile\.name\}/u);
    expect(home.match(/room=\{inTile\.inside\}/gu)).toHaveLength(2);
  });
});
