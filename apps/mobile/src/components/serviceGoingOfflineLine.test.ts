import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const going = readFileSync(new URL('./ServiceGoing.tsx', import.meta.url), 'utf8');
const sheetAt = going.indexOf('function GiveSheet(');
const screen = going.slice(0, sheetAt);
const sheet = going.slice(sheetAt);
const dropsOffline = /if \(online && refused\?\.offline === true\) setRefused\(null\);/u;

describe('the offline line on How it’s going leaves once back online (sc-34107)', () => {
  it('drops the line refusing Pause the tray or Give to… when the strip reads Connected', () => {
    expect(screen).toMatch(dropsOffline);
    expect(screen).toMatch(
      /function refuseOffline\(\): boolean \{\s+if \(online\) return false;\s+setRefused\(\{ line: t\('service\.going\.offline'\), offline: true \}\);/u,
    );
  });

  it('drops the Give to… sheet’s own offline line the same way', () => {
    expect(sheet).toMatch(dropsOffline);
    expect(sheet).toMatch(
      /if \(!online\) \{\s+setRefused\(\{ line: t\('service\.going\.offline'\), offline: true \}\);\s+return;/u,
    );
  });

  it('keeps a 409’s line, which is not an offline one', () => {
    expect(
      going.match(/givenLine\(t, error\) \?\? t\('service\.going\.failed'\), offline: false/gu),
    ).toHaveLength(2);
  });
});
