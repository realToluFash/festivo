import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const next = readFileSync(join('src', 'components', 'NextScreen.tsx'), 'utf8');
const tabs = readFileSync(join('src', 'components', 'ServiceTabs.tsx'), 'utf8');

describe('Next says where the waiter is now (sc-1361)', () => {
  it("says Floor's line under the strip when a section moves away or joins, and reads it out", () => {
    expect(next).toContain('sectionsMoved(was, read.yours)');
    expect(next).toContain('movedLine(t, now)');
    expect(next).toMatch(/if \(line != null && says\.current\) setHeard\(line\);/u);
    expect(next).toMatch(
      /<Strip freshness=\{floor\.freshness\} \/>\s+\{moved != null && <Moved line=\{moved\} testID="next\.moved" \/>\}/u,
    );
  });
});

describe('The moved line is said once, by the tab showing (sc-1361)', () => {
  it('lets Next say it while Next shows, and Floor otherwise', () => {
    expect(tabs).toContain("saysMoved={chosen === 'next'}");
    expect(tabs).toContain("saysMoved={chosen !== 'next'}");
  });
});

describe("Next's tab bar on a landscape tablet (sc-1361)", () => {
  it("sits at the foot of the list's column, not across the page", () => {
    expect(next).toMatch(
      /<View style=\{styles\.left\}>\s+<ScrollView[^>]*testID="next\.list">[\s\S]*?<\/ScrollView>\s+\{tabs\}\s+<\/View>/u,
    );
    expect(tabs).toContain("const barInNext = wide && chosen === 'next';");
    expect(tabs).toContain('{!barInNext && bar}');
  });
});
