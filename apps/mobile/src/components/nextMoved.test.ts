import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const next = readFileSync(join('src', 'components', 'NextScreen.tsx'), 'utf8');
const tabs = readFileSync(join('src', 'components', 'ServiceTabs.tsx'), 'utf8');
const floor = readFileSync(join('src', 'components', 'FloorScreen.tsx'), 'utf8');
const ask = readFileSync(join('src', 'components', 'AskAtTable.tsx'), 'utf8');

describe('Next says where the waiter is now (sc-1361)', () => {
  it("says Floor's line under the strip when a section moves away or joins, and reads it out", () => {
    expect(next).toMatch(/sectionsMoved\(\s*was\.map\(\(one\) => one\.id\),\s*read\.yours,\s*\)/u);
    expect(next).toContain('movedLine(t, was ?? [], read.yours)');
    expect(next).toMatch(/if \(line != null && says\.current\) announce\(line\);/u);
    const strip = next.indexOf('<Strip freshness={stripFreshness} />');
    const keptNotice = next.indexOf('<ServiceOfflineNotice line=');
    const movedLine = next.indexOf('{moved != null && <Moved line={moved} testID="next.moved" />');
    expect(strip).toBeGreaterThanOrEqual(0);
    expect(keptNotice).toBeGreaterThan(strip);
    expect(movedLine).toBeGreaterThan(keptNotice);
  });
});

describe('An answer tapped offline says so under the strip (sc-59426)', () => {
  it("draws Next's notice after the strip and the moved line, and Floor's after the table's strip", () => {
    expect(next).toMatch(
      /\{moved != null && <Moved line=\{moved\} testID="next\.moved" \/>\}\s+<Offline line=\{answering\.offline\} testID="next\.answerOffline" \/>/u,
    );
    expect(floor).toMatch(
      /<Strip freshness=\{freshness\} \/>\s+<Offline line=\{answerOffline\} testID="floor\.answerOffline" \/>/u,
    );
  });

  it("draws it under the strip on the phone's open-ask page too", () => {
    const page = /testID="next\.askPage">[\s\S]*?<\/ScrollView>/u.exec(next)?.[0] ?? '';

    expect(page).toMatch(
      /<Strip freshness=\{floor\.freshness\} \/>\s+<Offline line=\{answering\.offline\} testID="next\.askOffline" \/>\s+\{askPane\}/u,
    );
  });

  it('keeps the notice out of the open ask', () => {
    const open = /\nexport function AskOpen\([\s\S]*?\n\}\n/u.exec(ask)?.[0] ?? '';

    expect(open).toContain('<Refused line={refused} />');
    expect(open).not.toContain('Offline');
    expect(next).not.toMatch(/<AskOpen[^>]*offline/u);
  });
});

describe('The moved line is said once, by the tab showing (sc-1361)', () => {
  it('lets Next say it while Next shows, and Floor otherwise', () => {
    expect(tabs).toContain("saysMoved={chosen === 'next'}");
    expect(tabs).toContain("saysMoved={chosen !== 'next'}");
  });
});

describe("Next's tab bar on a landscape tablet (sc-1361)", () => {
  it("runs full width at the foot, as on Floor and Service, not inside the list's column", () => {
    expect(next).not.toContain('{tabs}');
    expect(tabs).not.toContain('barInNext');
    expect(tabs).toMatch(/<TeamTab\s[\s\S]*?\/>\s+<\/View>\s+\)\}\s+\{bar\}\s+<\/>/u);
  });
});
