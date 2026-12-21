import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const holdTop = readFileSync(join('src', 'demo', 'messages', 'HoldTop.tsx'), 'utf8');

describe('On a phone on its side the check opens at its top as Send puts the keys away (sc-199878, qa3 #200358)', () => {
  it('puts the page back to its top and settles the held check once the page stops scrolling', () => {
    expect(screen).toMatch(
      /if \(!onePage\) \{\s*page\.current\?\.scrollTo\(\{ y: 0, animated: false \}\);\s*settleHeld\(\);\s*\}\s*settlePage\(\);\s*\}, \[onePage, refusals, settlePage, settleHeld\]\);/u,
    );
  });

  it('settles the held check from the same rule as its layout does', () => {
    expect(holdTop).toContain('return { hold, onLayout, onContentSizeChange, settle };');
  });
});
