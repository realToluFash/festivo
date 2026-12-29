import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'MyNightScreen.tsx'), 'utf8');
const cant = readFileSync(join('src', 'components', 'CantMakeIt.tsx'), 'utf8');

function part(source: string, from: string, to: string): string {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);

  return source.slice(start, end);
}

describe("S3's tap before the window opens (sc-112423)", () => {
  it('reads the shifts ahead when Your night is not open yet, and is gone only when those are too', () => {
    expect(screen).toMatch(/useMyNight\(eventId, EVERY_MS, true\)/u);
    expect(screen).toMatch(
      /error\.status === 404\) \{\s*if \(ahead\) readAhead\(\);\s*else setSeen\(\{ kind: 'gone' \}\);/u,
    );
    expect(screen).toMatch(
      /api\.myShiftsAhead\(eventId\)\.then\(\s*\(shifts\) => current && setSeen\(\{ kind: 'ahead', ahead: shifts \}\),[^]*?error\.status === 404\)\s*setSeen\(\{ kind: 'gone' \}\);/u,
    );
  });

  it("shows the shifts ahead with Can't make it on each, and no way back", () => {
    expect(screen).toMatch(
      /if \(seen\.kind === 'ahead'\) return <Ahead ahead=\{seen\.ahead\} cant=\{cant\} \/>;/u,
    );
    const ahead = part(screen, 'function Ahead(', '\nfunction Night(');
    expect(ahead).toMatch(/ahead\.shifts\.map\([^]*\{cant\.acts\(one\)\}/u);
    expect(ahead).not.toMatch(/onBack|router\.back|myNight\.back|name="back"/u);
  });
});

describe("Your night once open, with Can't make it (sc-112423)", () => {
  it('offers it under Your shift and on each Later line', () => {
    expect(screen).toMatch(
      /night\.shift != null && <Shift night=\{night\} shift=\{night\.shift\} acts=\{cant\.acts\} \/>/u,
    );
    const shift = part(screen, 'export function Shift(', '\n}\n');
    expect(shift).toMatch(/\{crossesMidnight\(shift\)[^]*?\{acts\?\.\(shift\)\}/u);
    expect(shift).toMatch(
      /night\.later\.map\(\(later\)[^]*?myNight\.later[^]*?\{acts\?\.\(later\)\}/u,
    );
  });

  it('once marked, says the organisation has been told, with I can make it after all', () => {
    const acts = part(cant, 'function acts(', '\n  const asked');
    expect(acts).toMatch(
      /shift\.cantMakeIt \?[^]*?t\('myNight\.cantMakeIt\.told', \{ organisation \}\)[^]*?label=\{t\('myNight\.cantMakeIt\.afterAll'\)\}[^]*?onPress=\{\(\) => void unmark\(shift\)\}[^]*?\) : \([^]*?label=\{t\('myNight\.cantMakeIt\.press'\)\}[^]*?onPress=\{\(\) => press\(shift\)\}/u,
    );
  });
});
