import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventsScreen.tsx'), 'utf8');
const home = readFileSync(join('src', 'components', 'EventsHome.tsx'), 'utf8');

describe("Events' two tiles (sc-23284)", () => {
  it('sit above Search on the home and on results, and not on a first run', () => {
    expect(screen).toMatch(/\{tiles\}\s*\{searchRow\(false\)\}\s*\{results\}/u);
    expect(screen).toMatch(/\{tiles\}\s*\{searchRow\(searchOff\)\}\s*<EventsHome/u);
    expect(screen).toMatch(/hasNoEvents\(load\) \? \(\s*<EventsFirstRun/u);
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
      /t\(TILE_WORDS\[one\.id\]\.reads, \{ figure: one\.figure, line: one\.line \}\)/u,
    );
  });

  it('show the chosen tile’s events in the tabs’ place, of every event the tiles count, with Clear', () => {
    expect(home).toMatch(
      /if \(tile != null\) \{\s*const tileEvents = eventsOfTile\(tile, tabs\.upcoming\);/u,
    );
    expect(home).toMatch(/total: guestTilesOf\(counted\)\.events/u);
    expect(home).toMatch(/label=\{t\('eventsScreen\.tileClear'\)\}\s*onPress=\{onClearTile\}/u);
  });

  it('forget the chosen tile on Switch organisation', () => {
    expect(screen).toMatch(
      /const tile = chosenTile\.in === organisationId \? chosenTile : \{ in: organisationId, tile: null \};/u,
    );
  });
});
