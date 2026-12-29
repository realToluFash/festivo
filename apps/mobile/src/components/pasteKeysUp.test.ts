import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const paste = readFileSync(join('src', 'components', 'PasteReply.tsx'), 'utf8');
const start = paste.indexOf('const ApplePaste = memo(');
const apple = paste.slice(start, paste.indexOf('export function PasteButton(', start));

describe("Apple's Paste with the keys up (sc-57731)", () => {
  it('holds its own press, so Paste code pastes on its first press beside a focused field', () => {
    expect(apple).toMatch(/<View\s+onStartShouldSetResponder=\{holdsPress\}/u);
    expect(paste).toMatch(/const holdsPress = \(\) => true;/u);
  });
});
