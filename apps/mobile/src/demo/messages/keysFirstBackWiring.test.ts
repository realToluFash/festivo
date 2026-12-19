import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'demo', 'messages', 'MessagesOverlays.tsx'), 'utf8');
const picker = source.slice(source.indexOf('export function MatchPicker('));

describe("Who is this?'s sheet runs keys-first Back (sc-194920)", () => {
  it('hands the sheet the rule rather than its plain close', () => {
    expect(picker).toMatch(/<Sheet\s+open=\{open\}\s+onClose=\{backOrDrag\}/);
  });

  it('stamps the end of a touch on its content, so a closing drag still closes', () => {
    expect(picker).toMatch(
      /onTouchEnd=\{\(\) => \{\s+touchEndedAt\.current = performance\.now\(\);/,
    );
  });

  it('drops only the keys when the rule says so', () => {
    expect(picker).toMatch(
      /if \(keysOnly\) \{\s+searchRef\.current\?\.blur\(\);\s+Keyboard\.dismiss\(\);\s+return;/,
    );
  });
});
