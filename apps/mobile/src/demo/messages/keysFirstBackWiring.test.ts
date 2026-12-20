import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'demo', 'messages', 'MessagesOverlays.tsx'), 'utf8');
const picker = source.slice(source.indexOf('export function MatchPicker('));
const sheet = /<Sheet\b[^>]*>/u.exec(picker)?.[0];

describe("Who is this?'s sheet runs keys-first Back (sc-194920)", () => {
  it('uses the keys-first handler for Back', () => {
    expect(sheet).toContain('onBack={back}');
  });

  it('gives a closing drag the plain close callback', () => {
    expect(sheet).toContain('onClose={onClose}');
  });

  it('drops only the keys when the rule says so', () => {
    expect(picker).toMatch(
      /if \(keysOnly\) \{\s+searchRef\.current\?\.blur\(\);\s+Keyboard\.dismiss\(\);\s+return;/,
    );
  });
});
