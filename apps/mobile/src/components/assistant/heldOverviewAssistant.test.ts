import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { shownPlaces } from '../../kit/outsideEvent.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const parts = read('./AssistantParts.tsx');
const state = read('./EventAssistant.tsx');
const appFrame = read('../AppFrame.tsx');
const screen = read('../EventScreen.tsx');
const dates = read('../../../app/events/[id]/dates.tsx');
const outside = read('../OutsideOverview.tsx');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';
const header = block(appFrame, 'FrameHeader');
const bareTop = block(appFrame, 'BareTop');

describe('Assistant on the bare Overview of an event held from outside (sc-169463)', () => {
  it('puts Assistant at the end of the bare top row, with ‹ at its start when a screen is behind', () => {
    expect(bareTop).toMatch(
      /\{back != null && <FrameBack back=\{back\} cap=\{cap\} besideShown=\{false\} \/>\}\s*<View style=\{styles\.bareApart\} \/>\s*<AssistantButton \/>/u,
    );
  });

  it('draws that row on a phone and upright, with and without ‹, and never the bell there', () => {
    expect(header).toMatch(
      /\{bare \? <BareTop back=\{back\} cap=\{cap\} \/> : eventBackAndBell\}/u,
    );
    expect(header).toMatch(/if \(bare\)\s*return \(\s*<BareTop/u);
    expect(bareTop).not.toMatch(/Bell/u);
  });

  it('leaves no top row while Off with no ‹, as sc-113614 drew it', () => {
    expect(bareTop).toMatch(/const asks = assistant != null && !assistant\.off;/u);
    expect(bareTop).toMatch(
      /if \(back == null && !asks\) return empty == null \? null : <View style=\{empty\} \/>;/u,
    );
  });

  it('reads Off through the event, which an outside holder may, not through the organisation, which answers them 404', () => {
    expect(state).toMatch(
      /api\.eventAssistantSwitch\(eventId\)\.then\(\s*\(now\) => \{\s*if \(current\) setOff\(!now\.on\);/u,
    );
    expect(state).not.toMatch(/api\.assistantSwitch\(/u);
  });

  it('is disabled while Unavailable, the button sc-3983’s own', () => {
    expect(block(parts, 'AssistantButton')).toMatch(
      /kind=\{assistant\.unavailable \? 'off' : 'secondary'\}/u,
    );
    expect(block(parts, 'AssistantButton')).toMatch(/height=\{tokens\.sizeHit\}/u);
    expect(block(parts, 'AssistantButton')).toMatch(/t\('assistant\.title'\)/u);
  });

  it('sits at the top right of the pane on its side, above the card, with Unavailable’s line under it', () => {
    expect(screen).toMatch(
      /\{kind === 'tabletLandscape' && <AssistantAtPaneTop \/>\}\s*<OutsideOverview/u,
    );
    expect(block(parts, 'AssistantAtPaneTop')).toMatch(
      /if \(assistant == null \|\| assistant\.off\) return null;/u,
    );
    expect(block(parts, 'AssistantAtPaneTop')).toMatch(
      /<AssistantButton \/>\s*<\/View>\s*<AssistantUnavailableLine \/>/u,
    );
    expect(appFrame).toMatch(/\{inEvent != null &&\s+inEvent\.bare !== true &&/u);
  });

  it('draws Unavailable’s line under the bare top row: upright before the tabs, on a phone with the 12 pt between it and the card', () => {
    expect(bareTop).toMatch(
      /<View style=\{phone != null && \[styles\.bareBackPhone, phone\]\}>\s*<View style=\{styles\.bareBackRow\}>[\s\S]*?<AssistantButton \/>\s*<\/View>\s*<AssistantUnavailableLine \/>\s*<\/View>/u,
    );
    expect(header).toMatch(
      /<BareTop back=\{back\} cap=\{cap\} \/> : eventBackAndBell\}\s*\{!bare && <AssistantUnavailableLine \/>\}\s*<Pills entries=\{entries\} scrolls \/>/u,
    );
    expect(appFrame).toMatch(
      /bareBackPhone: \{ paddingHorizontal: tokens\.spaceXxl, paddingBottom: tokens\.spaceLg \}/u,
    );
  });

  it('keeps the Offline band 18 off the card on a phone and upright, and 16 under the tabs upright, only while it is drawn (sc-223427, sc-225242)', () => {
    expect(screen).toMatch(
      /topUnderBand=\{bare && kind !== 'tabletLandscape' \? 18 : undefined\}/u,
    );
    expect(appFrame).toMatch(
      /const bandUnderBareTabs =\s*framed && kind === 'tabletPortrait' && inEvent\?\.bare === true && bandDrawn;/u,
    );
    expect(appFrame).toMatch(/bandUnderBareTabs && styles\.bandUnderBareTabs,/u);
    expect(appFrame).toMatch(/bandUnderBareTabs: \{ paddingTop: tokens\.spaceXl \}/u);
  });

  it('starts the card 16 under the tabs upright and 18 under Assistant on its side (sc-225242)', () => {
    expect(screen).toMatch(
      /\.\.\.\(bare && kind === 'tabletPortrait' \? styles\.bareUpright : null\),\s*\}\}/u,
    );
    expect(screen).toMatch(/bareUpright: \{ paddingTop: tokens\.spaceXl \}/u);
    expect(screen).toMatch(
      /<Arrived style=\{styles\.bareStack\}>\s*\{kind === 'tabletLandscape' && <AssistantAtPaneTop \/>\}/u,
    );
    expect(screen).toMatch(/bareStack: \{ gap: 18 \}/u);
  });

  it('starts the first row 18 under the card, and Signed in as 18 under the rows, on every layout (sc-225242)', () => {
    expect(outside).toMatch(/<View style=\{styles\.stack\} testID="outside\.overview">/u);
    expect(outside).toMatch(/\n {2}stack: \{ gap: 18 \},/u);
  });

  it('keeps Back to event 18 under the Offline band on that All dates upright (sc-225242)', () => {
    expect(dates).toMatch(/topUnderBand=\{bare && upright \? 18 : undefined\}/u);
  });

  it('starts Back to event 16 under the tabs on that All dates upright, and nowhere else (sc-225326)', () => {
    expect(dates).toMatch(
      /contentStyle=\{\{ \.\.\.pushedBody\(kind\), \.\.\.\(bare && upright \? styles\.bareUpright : null\) \}\}/u,
    );
    expect(dates).toMatch(/bareUpright: \{ paddingTop: tokens\.spaceXl \}/u);
  });

  it('opens the sheet on a phone and upright and the panel beside the pane on its side', () => {
    expect(screen).toMatch(/\{frame\}\s*<AssistantSheet \/>\s*<\/EventAssistant>/u);
    expect(appFrame).toMatch(/\{sideCard && <AssistantBeside \/>\}/u);
  });

  it('opens only the areas in that person’s navigation: Messages and Budget inert at Can view, every area at a service level', () => {
    expect(screen).toMatch(/shown=\{shownPlaces\(outside\?\.role \?\? null, hiddenAreas\)\}/u);
    for (const role of ['can_view', 'can_check_in'] as const) {
      expect(shownPlaces(role, [])).toEqual(
        expect.arrayContaining(['guests', 'seating', 'schedule']),
      );
      expect(shownPlaces(role, [])).not.toContain('messages');
      expect(shownPlaces(role, [])).not.toContain('budget');
    }
    expect(shownPlaces('can_work_floor', [])).toEqual(['overview']);
  });

  it('frames All dates in that person’s own navigation', () => {
    expect(dates).toMatch(/const outside = outsideOn\(useSignedIn\(\), id\);/u);
    expect(dates).toMatch(
      /outside: outside == null \? undefined : \{ id: outside\.id, role: outside\.role \},/u,
    );
    expect(screen).toMatch(
      /onDates=\{\(\) =>\s*leaveThen\(\(\) => router\.push\(`\/events\/\$\{encodeURIComponent\(eventId\)\}\/dates`\)\)\s*\}/u,
    );
  });

  it('heads that All dates below Can edit as the demo does: no ‹ event row upright, no bell anywhere', () => {
    expect(dates).toMatch(/const bare = outside != null && readsOverview\(outside\.role\);/u);
    expect(dates).toMatch(/: bare && upright \? undefined : eventUp/u);
    expect(dates).toMatch(/\bbare,\n\s*\}\}/u);
    expect(dates).toMatch(
      /\{bare \? \(\s*<BellInPane\.Provider value=\{false\}>\{pushedTitle\}<\/BellInPane\.Provider>/u,
    );
    expect(dates).toMatch(/swipe=\{upright \? \(bare \? back : eventUp\.onPress\) : null\}/u);
  });
});
