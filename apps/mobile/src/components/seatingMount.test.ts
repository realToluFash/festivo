import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');

describe('the Seating area on every width (sc-5033)', () => {
  it('mounts on a tablet as on a phone, with no phone-only gate (#134240)', () => {
    expect(screen).toMatch(
      /\n\s*const seating = area === 'seating' && event != null && !noSeating;\n/u,
    );
  });
});
