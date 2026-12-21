import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const tab = read('./ServiceTab.tsx');
const queue = read('./ServiceQueue.tsx');

describe('The Service sheets’ padding (sc-34107)', () => {
  it.each([
    ['the Fire sheet', tab],
    ['the queue’s section sheet', queue],
  ])('pads %s on every side, its heading 27 below the top edge on a phone', (_, source) => {
    expect(source).toContain('sheet: { gap: tokens.spaceSm, padding: tokens.spaceXxl },');
    expect(source).toContain('sheetUnderGrabber: { paddingTop: 27 - SHEET_GRABBER_STRIP },');
    expect(source).toContain("const phone = useLayout().kind === 'phone';");
    expect(source).toMatch(
      /<SheetScrollView\s+holdsHeading\s[^>]*contentContainerStyle=\{\[styles\.sheet, phone && styles\.sheetUnderGrabber\]\}/u,
    );
    expect(source).toMatch(/<Sheet\s[^>]*scrimLabel=/u);
  });

  it('keeps the top padding on the confirm, which has no strip', () => {
    const confirm = tab.slice(tab.indexOf('function ConfirmSheet('));

    expect(confirm).toMatch(/<Sheet open=\{confirming != null\}[^>]*>/u);
    expect(confirm).toContain('<View style={styles.sheet}>');
  });
});
