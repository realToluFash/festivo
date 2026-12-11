import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');

describe('Seating offline (sc-5034, qa6’s #149554)', () => {
  it('draws only its own notice: the app-wide band does not show over it', () => {
    expect(screen).toContain("const ownOffline = ownBar || (area === 'seating' && !noSeating);");
    expect(screen).toContain('ownOffline ? null : opened.stale');
  });

  it('puts the tablet’s offline line ahead of any message in the white bar', () => {
    expect(seating).toMatch(/const bar: Message \| null =\s+offlineLine \?\?\s+message \?\?/u);
  });
});
