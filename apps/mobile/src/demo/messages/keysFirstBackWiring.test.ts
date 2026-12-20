import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'demo', 'messages', 'MessagesOverlays.tsx'), 'utf8');
const pickerStart = source.indexOf('export function MatchPicker(');
const nextExport = source.indexOf('export function ', pickerStart + 1);
const picker = source.slice(pickerStart, nextExport === -1 ? undefined : nextExport);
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

describe('Who is this? opens with the keys down, as the product does (sc-195433)', () => {
  it('never focuses the search on its own', () => {
    expect(picker.slice(0, picker.indexOf('const body = ('))).not.toContain('.focus()');
    expect(picker).not.toContain('onLayout');
  });
});
