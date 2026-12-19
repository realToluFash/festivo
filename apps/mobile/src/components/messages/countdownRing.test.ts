import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const unsent = readFileSync(join('src', 'components', 'messages', 'Unsent.tsx'), 'utf8');

describe('The countdown’s ring, in line with Sending in (sc-114844, on qa4’s #118739)', () => {
  it('sits in a box its own size, as the demo’s does, not the paused line’s 10-point dot', () => {
    expect(unsent).toContain('ring: { width: 28, height: 28 },');
    expect(unsent).toContain('<View style={styles.dot} />');
  });
});
