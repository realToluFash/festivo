import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'events', file), 'utf8');
const newEvent = read('NewEvent.tsx');
const edits = read('EventEdits.tsx');
const venue = edits.slice(
  edits.indexOf('export function VenueFields('),
  edits.indexOf('function useCreditLanguage('),
);
const venueEdit = edits.slice(edits.indexOf('function VenueEdit('));

describe("the demo's New event brings Address suggestions into view as the product does (sc-141232)", () => {
  it("scrolls the form in the product's scroller, a plain one only for the enquiry lead", () => {
    expect(newEvent).toMatch(
      /<BodyScroll scrollRef=\{from\?\.leadInView === true \? scrollRef : null\}>/u,
    );
    expect(newEvent).toMatch(
      /scrollRef == null \? \(\s*<FocusedBodyScroll \{\.\.\.props\}>\{children\}<\/FocusedBodyScroll>/u,
    );
  });

  it('asks for it on New event only, leaving the Venue edit as it was', () => {
    expect(newEvent).toMatch(
      /<VenueFields\s[\s\S]*?\blistInSight\s+afterName=\{[^}]*\}\s+testID="events\.new\.venue"/u,
    );
    expect(venue).toContain('listInSight={listInSight}');
    expect(venueEdit).not.toMatch(/listInSight/u);
  });

  it('gives VenueFieldsView a new suggestions array only with a new answer', () => {
    expect(venue).toMatch(
      /const found = useMemo\(\s*\(\) => \(chosen == null && !down \? suggestionsFor\(address\) : \[\]\),\s*\[address, chosen, down\],/u,
    );
    expect(venue).toMatch(/const suggestions = useMemo<Suggested\[\]>\([\s\S]*?\[found\],/u);
    expect(venue).toContain('suggestions={suggestions}');
  });
});

describe("the demo's New event scrolls under a finger while Address shows suggestions (sc-155560)", () => {
  const bodyScroll = newEvent.slice(
    newEvent.indexOf('function BodyScroll('),
    newEvent.indexOf('function Part('),
  );
  const props = bodyScroll.slice(
    bodyScroll.indexOf('const props = {'),
    bodyScroll.indexOf('} as const;'),
  );

  it('keeps the form scrollable and the keys up through a swipe, a tap on a suggestion kept for the suggestion', () => {
    expect(props).toContain("keyboardShouldPersistTaps: 'handled'");
    expect(bodyScroll).not.toMatch(/scrollEnabled|keyboardDismissMode|pointerEvents/u);
    expect(newEvent).not.toMatch(/scrollEnabled|keyboardDismissMode/u);
  });
});
