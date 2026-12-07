import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

function source(file: string): string {
  return readFileSync(join('src', 'components', file), 'utf8');
}

function between(text: string, from: string, to: string): string {
  const at = text.indexOf(from);
  if (at < 0) throw new Error(`No ${from} in the source.`);

  return text.slice(at, text.indexOf(to, at));
}

describe('labels sized by their words, on a narrow Android phone at its largest font size (sc-131075)', () => {
  it("draws This week's wrapping row title with whole words, given the room it wraps in", () => {
    const rowTitle = between(source('TodayParts.tsx'), 'function RowTitle(', '\nfunction ');

    expect(rowTitle).toMatch(
      /known && !oneLine \? \(\s+<CappedWholeWords[^>]*\sroom=\{room\}\s+breakAfterHyphens\s/su,
    );
  });

  it("draws Settings' role chip a piece at a time, in the room its words have (sc-134573)", () => {
    const chip = between(source('SettingsHome.tsx'), 'styles.roleChip', '</Glass>');

    expect(chip).toMatch(/<RoleChipWords\s+line=\{t\('settings\.personRole', role\)\}/su);
    expect(chip).toMatch(
      /room=\{wholePixelRoom\(words - 2 \* CHIP_PADDING, PixelRatio\.get\(\)\)\}/su,
    );
  });
});

describe("a label's words measured whole, whatever width its caller draws it at (sc-131075)", () => {
  it('measures each word at its own width, never at the width the row title gives its text', () => {
    const title = source('Title.tsx');

    expect(source('TodayParts.tsx')).toMatch(/style=\{\{ width: room \}\}/u);
    expect(title).toMatch(/style=\{\[look\.style, styles\.word\]\}/u);
    expect(title).toMatch(/\n {2}word: \{[^}]*\bwidth: 'auto'[^}]*\},/u);
  });
});
