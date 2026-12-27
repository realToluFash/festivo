import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const home = readFileSync(join('src', 'components', 'SettingsHome.tsx'), 'utf8');
const rows = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');
const parts = readFileSync(join('src', 'components', 'SettingsParts.tsx'), 'utf8');

function style(name: string): string {
  const at = home.indexOf(`  ${name}: `);
  if (at < 0) throw new Error(`SettingsHome.tsx in components has no ${name} style.`);

  return home.slice(at, home.indexOf('\n  ', at + 1));
}

describe('the Settings column on the iPad on its side, lit with Tint and no ring (sc-31724)', () => {
  it('lights an open section’s row as a selected row is lit: Tint at radius 12, no border', () => {
    expect(style('rowOpen')).toBe('  rowOpen: SELECTED_ROW,');
    expect(rows).toMatch(
      /SELECTED_ROW = \{\s+borderRadius: tokens\.radiusRow,\s+backgroundColor: tokens\.colorAccentTint,\s+\} as const;/u,
    );
  });

  it('lights Your account’s card with a Tint plate 10 past it, following its corners, and no ring', () => {
    expect(home).toMatch(/const LIT_PAST = tokens\.spaceMd;/u);
    expect(style('personPlate')).toBe('  personPlate: { margin: -LIT_PAST, padding: LIT_PAST },');
    expect(home).toMatch(
      /open && \{ backgroundColor: tokens\.colorAccentTint, borderRadius: look\.radius \+ LIT_PAST \}/u,
    );
  });

  it('draws no ring around anything open in the list', () => {
    expect(home).not.toMatch(/borderColor: tokens\.colorAccent\b/u);
    expect(home).not.toMatch(/personOpen/u);
  });
});

describe('the Settings card at twice the text size (sc-37298)', () => {
  it('drops the 60 tile only on a phone at the accessibility sizes', () => {
    expect(home).toMatch(/const largest = useAccessibilitySizes\(\);/u);
    expect(home).toMatch(/const tileShown = size !== 'phone' \|\| !largest;/u);
  });
});

describe('Sign out at the largest text sizes (sc-66900)', () => {
  it('draws Settings’ Sign out as a pill that grows to hold its words', () => {
    expect(home).toMatch(/glyph="signOut"\s+height=\{height\}\s+grows\s/u);
  });

  it('grows the pill from main’s height, a capsule 12 above and below its words, which wrap rather than cut', () => {
    expect(parts).toContain('const pad = grownPad(height, textSize, ring);');
    expect(parts).toMatch(
      /styles\.pillGrows,\s+\{\s+minHeight: Math\.max\(height, held\.height \+ 2 \* \(pad \+ ring\)\),\s+paddingVertical: pad,\s+\}/u,
    );
    expect(parts).toMatch(/pillGrows: \{ borderRadius: tokens\.radiusPill \}/u);
    expect(parts).toMatch(/numberOfLines=\{grows \? undefined : 1\}/u);
  });
});
