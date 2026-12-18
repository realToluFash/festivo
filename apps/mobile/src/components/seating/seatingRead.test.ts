import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');

describe('Seating reads around a successful write (sc-191004)', () => {
  it('checks for an intervening write before displaying or keeping a refresh', () => {
    expect(seating).toMatch(
      /const version = writeVersion\.current;\s+const isCurrent = \(\) => live && version === writeVersion\.current;\s+watch\(\s+Promise\.all\(\[api\.seating\(event\.id\)/u,
    );
    expect(seating).toMatch(
      /\(\[seating, numbers\]\) => \{\s+if \(!isCurrent\(\)\) return;\s+keepPlan\(event\.id, \{ seating, numbers \}\);\s+setLoad/u,
    );
  });

  it('invalidates older reads on adoption and keeps a later Undo summary', () => {
    expect(seating).toMatch(
      /const adopt = \(seating: Seating\) => \{\s+const version = \+\+writeVersion\.current;\s+setLoad/u,
    );
    expect(seating).toMatch(
      /\(numbers\) => \{\s+if \(version !== writeVersion\.current\) return;\s+setLoad/u,
    );
  });
});
