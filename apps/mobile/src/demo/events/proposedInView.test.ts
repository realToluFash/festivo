import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const newEvent = readFileSync(join('src', 'demo', 'events', 'NewEvent.tsx'), 'utf8');
const draft = readFileSync(join('src', 'demo', 'enquiries', 'AssistantDraft.tsx'), 'utf8');
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  return start < 0 ? '' : text.slice(start, text.indexOf(to, start));
};

describe('a proposal brings its field into view with the keys down (sc-31233, #176141)', () => {
  const bring = between(newEvent, 'const bringProposed', 'const bringTyped');
  const fields = between(newEvent, 'const focusField', 'const assistant = useAssistant');

  it('on Android moves the screen reader only once the scroll lands, as focusPicker does (sc-43907)', () => {
    expect(bring).toMatch(
      /Platform\.OS === 'android'\)\s*return fieldChecked\(true, view, \(\) => moveScreenReaderFocus\(view\)\);/u,
    );
  });

  it('scrolls the field into view before the screen reader moves to it', () => {
    expect(bring).toMatch(
      /fieldChecked\(true, view\);\s*readLater\.current = setTimeout\(\(\) => moveScreenReaderFocus\(view\), SETTLED_MS\);/u,
    );
  });

  it('brings every field that way, the four pickers included', () => {
    expect(fields).not.toMatch(/moveScreenReaderFocus|focusChecked|focusRefused/u);
    expect(fields).toMatch(/bringProposed\(picker\.current\);/u);
    expect(fields.match(/bringTyped\(/gu)).toHaveLength(3);
  });
});

describe('Proposed and its source line are one stop named for its field (sc-31233)', () => {
  const strip = between(draft, 'const strip = ', '<View style={styles.actions}>');

  it('wraps the mark and the source in the one accessible view', () => {
    const stop = between(strip, 'accessibilityLabel={AD.proposedFor(', '\n        </View>');

    expect(strip.match(/\baccessible\b/gu)).toHaveLength(1);
    expect(stop).toContain('{AD.proposed}');
    expect(stop).toContain('{source}');
  });

  it('lets the mark hug its word, as the product does (#179154)', () => {
    expect(between(strip, '<View\n          accessible', '>')).toContain('style={styles.strip}');
  });
});

describe('NewEvent.tsx focuses a field without raising the keys', () => {
  it('calls only focusRefused between bringProposed and the assistant', () => {
    const path = between(newEvent, 'const bringProposed', 'const assistant = useAssistant');

    expect(path, 'the proposal path in NewEvent.tsx').not.toBe('');
    expect(path.match(/\bfocus\w*\(/gu), 'focusChecked and focus() raise hidden keys.').toEqual([
      'focusRefused(',
    ]);
  });
});

describe('NewEvent.tsx puts each proposal where the product does (#179154, #179157)', () => {
  it('reads Host under the first name and Venue name under Venue name', () => {
    expect(newEvent).toContain("afterFirstName={assistant?.strip('host')}");
    expect(newEvent).toContain("afterName={assistant?.strip('venueName')}");
  });

  it('puts Ends proposal 12 pt under its hint once, whether the demo or DatePair adds it (#179537)', () => {
    const edits = readFileSync(join('src', 'components', 'EventEdits.tsx'), 'utf8');
    const added = /marginTop: tokens\.spaceLg - tokens\.spaceXs \}/u;
    const inDemo = /pastLines: \{ marginTop: tokens\.spaceLg - tokens\.spaceXs \}/u.test(newEvent);
    const inPair = /proposalAfterLines: \{ marginTop: tokens\.spaceLg - tokens\.spaceXs \}/u.test(
      edits,
    );
    expect(added.test(newEvent) || added.test(edits)).toBe(true);
    expect(inDemo && inPair, 'DatePair now adds the 12 pt: drop pastLines from NewEvent.tsx.').toBe(
      false,
    );
  });
});
