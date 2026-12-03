import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const newEvent = read('NewEvent.tsx');
const edits = read('EventEdits.tsx');
const overlays = read('SummaryOverlays.tsx');
const screen = overlays.slice(overlays.indexOf('export function FocusedScreen('));

describe("a field tapped on the app's New event opens above the keys and Create event (sc-116514)", () => {
  it('scrolls the form in the scroller the focused screen keeps the focused field in sight in', () => {
    expect(newEvent).toMatch(
      /<FocusedBodyScroll\s[\s\S]*<\/FocusedBodyScroll>\s*<View style=\{\[styles\.foot/u,
    );
    expect(newEvent).not.toMatch(/<ScrollView\b/u);
  });

  it("hands the in-sight hook's scroll, offset and resize to a body that brings its own scroller", () => {
    expect(screen).toContain('useFocusedFieldInSight(scroll, offset, origin);');
    expect(screen).toMatch(/useState<BodyScroll>\(\(\) => \(\{\s*ref: scroll,/u);
    expect(screen).toMatch(/onLayout: \(\) => resized\(\),/u);
    expect(screen).toMatch(
      /onScroll: \(event\) => \{\s*offset\.current = event\.nativeEvent\.contentOffset\.y;/u,
    );
    expect(screen).toMatch(/<BodyScrollContext\.Provider value=\{bodyScroll\}>/u);
    expect(overlays).toMatch(/return <ScrollView \{\.\.\.props\} \{\.\.\.body\} \/>;/u);
  });
});

describe("the app's New event brings Address suggestions into view as they arrive (sc-123666)", () => {
  const venue = edits.slice(edits.indexOf('export function VenueFieldsView('));

  it('asks for it on New event only, leaving the Venue edit as it was', () => {
    expect(newEvent).toMatch(
      /<VenueFieldsView\s[\s\S]*?\blistInSight\s+testID="eventForm\.venue"/u,
    );
    expect(read('EventPartEdits.tsx')).not.toMatch(/listInSight/u);
  });

  it('signals each set laid out under the address while the address has focus, with its first suggestion, new after none', () => {
    expect(venue).toMatch(/const fresh = listed\.current == null;/u);
    expect(venue).toMatch(
      /if \(listInSight && set !== '' && addressRef\?\.current\?\.isFocused\(\) === true\)\s+fieldListed\(firstSuggestion\.current, fresh\);/u,
    );
    expect(venue).toMatch(/ref=\{index === 0 \? firstSuggestion : undefined\}/u);
  });
});
