import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { showsEnd } from './keptEnd.ts';

describe('a phone Messages list read to its end (sc-196444)', () => {
  it('shows its end when scrolled to the foot of its content', () => {
    expect(showsEnd(900, 700, 1600)).toBe(true);
  });

  it('shows its end within a settled bounce of the foot', () => {
    expect(showsEnd(897, 700, 1600)).toBe(true);
  });

  it('does not when a row or more is still below', () => {
    expect(showsEnd(847, 700, 1600)).toBe(false);
  });

  it('does not before it is measured, or when it all fits', () => {
    expect(showsEnd(0, 0, 0)).toBe(false);
    expect(showsEnd(0, 700, 600)).toBe(false);
  });

  it('is kept by the phone list’s scroll', () => {
    const source = readFileSync(join(__dirname, 'EventMessages.tsx'), 'utf8');

    expect(source).toMatch(
      /listEndRoom\(underTabs, pinsComposer \? pinnedHeight : null\) \},\s+\]\}\s+ref=\{listScroll\}\s+\{\.\.\.keptEnd\}/u,
    );
  });
});
