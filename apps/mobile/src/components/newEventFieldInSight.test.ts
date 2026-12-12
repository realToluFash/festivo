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
    expect(screen).toMatch(/\} = useFocusedFieldInSight\(\s*scroll,\s*offset,\s*origin,/u);
    expect(screen).toMatch(/useState<BodyScroll>\(\(\) => \(\{\s*ref: scroll,/u);
    expect(screen).toMatch(/onLayout: \(\) => \{\s*resized\(\);/u);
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

  it('signals each answer laid out under the address while it has focus, the same set again included, with its box and first suggestion, new after none', () => {
    expect(newEvent).toMatch(
      /const suggestions = useMemo<Suggested\[\]>\([\s\S]*?\[seen\.suggestions\],/u,
    );
    expect(venue).toMatch(/\}, \[suggestions, listInSight, addressRef\]\);/u);
    expect(venue).toMatch(/const fresh = !listed\.current;/u);
    expect(venue).toMatch(
      /if \(box\?\.isFocused\(\) === true\) fieldListed\(box, firstSuggestion\.current, fresh\);/u,
    );
    expect(venue).toMatch(/ref=\{index === 0 \? firstSuggestion : undefined\}/u);
  });

  it('says the suggestions have gone when a shown set empties under the focused address', () => {
    expect(venue).toMatch(
      /if \(!listed\.current\) \{\s+if \(!fresh && box\?\.isFocused\(\) === true\) fieldUnlisted\(\);/u,
    );
  });

  it('holds the picks as each set arrives, and a tap on a suggestion while they are held picks nothing', () => {
    expect(venue).toMatch(/return;\s+\}\s+holdPicks\(\);/u);
    expect(venue).toMatch(/if \(!listInSight \|\| !picksHeld\(\)\) onSuggestion\(one\.key\);/u);
  });

  it("tells the in-sight hook of the form's own scrolls, and of a finger on it, touching or dragging, and of the glide after a swipe", () => {
    expect(screen).toMatch(
      /offset\.current = event\.nativeEvent\.contentOffset\.y;\s+scrolled\(\);/u,
    );
    expect(screen).toContain('onTouchStart: () => touched(true),');
    expect(screen).toContain('onTouchEnd: () => touched(false),');
    expect(screen).toContain('onTouchCancel: () => touched(false),');
    expect(screen).toContain('onScrollBeginDrag: () => dragged(true),');
    expect(screen).toContain('onScrollEndDrag: () => dragged(false),');
    expect(screen).toContain('onMomentumScrollBegin: () => glided(true),');
    expect(screen).toContain('onMomentumScrollEnd: () => glided(false),');
  });
});

describe("the app's New event scrolls under a finger while Address shows suggestions (sc-155560)", () => {
  const scroller = newEvent.slice(
    newEvent.indexOf('<FocusedBodyScroll'),
    newEvent.indexOf('>', newEvent.indexOf('<FocusedBodyScroll')),
  );

  it('keeps the form scrollable and the keys up through a swipe, a tap on a suggestion kept for the suggestion', () => {
    expect(scroller).toContain('keyboardShouldPersistTaps="handled"');
    expect(scroller).not.toMatch(/scrollEnabled|keyboardDismissMode|pointerEvents/u);
    expect(screen).not.toMatch(/scrollEnabled|keyboardDismissMode/u);
  });
});
