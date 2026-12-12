import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const going = readFileSync(new URL('./ServiceGoing.tsx', import.meta.url), 'utf8');
const sheet = going.slice(going.indexOf('function GiveSheet('));

describe('Give to… with nobody else on the section (sc-34107)', () => {
  it('offers Team on the tray’s section under the line, only when nobody can take the tray', () => {
    expect(sheet).toMatch(
      /candidates\.length === 0 \? \(\s+<View style=\{styles\.nobody\}>[\s\S]+?service\.going\.nobodyElse[\s\S]+?section != null && onTeam != null && \(\s+<SecondaryButton\s+label=\{t\('service\.team\.title'\)\}[\s\S]+?onTeam\(section\.id\);[\s\S]+?<\/View>\s+\) : \(\s+candidates\.map/u,
    );
    expect(sheet.match(/service\.team\.title/gu)).toHaveLength(1);
  });

  it('closes the sheet, leaving the screen reader’s focus to Team, then opens Team', () => {
    expect(going).toMatch(
      /<GiveSheet[\s\S]+?: \(section\) => \{[^}]*opener\.current = null;\s+closeGive\(\);\s+onTeam\(section\);\s+\}/u,
    );
  });
});
