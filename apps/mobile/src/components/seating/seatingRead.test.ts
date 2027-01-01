import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');

describe('Seating reads around a successful write (sc-191004)', () => {
  it('checks for an intervening write before displaying or keeping a refresh', () => {
    expect(seating).toMatch(
      /const version = writeVersion\.current;\s+const heardBefore = heardPlans\.current;\s+const isCurrent = \(\) => read\.live\(\) && version === writeVersion\.current;\s+watch\(\s*Promise\.all\(\[api\.seating\(event\.id\)/u,
    );
    expect(seating).toMatch(
      /\(\[seating, numbers\]\) => \{\s+if \(!isCurrent\(\)\) return;[^]+?keepPlan\(event\.id, \{ seating, numbers \}\);\s+setLoad/u,
    );
  });

  it('reads again, and keeps the plan on screen, when a colleague’s plan was heard during the read (sc-202198)', () => {
    expect(seating).toMatch(/if \(heard\.kind === 'seating'\) heardPlans\.current \+= 1;/u);
    expect(seating).toMatch(
      /if \(!isCurrent\(\)\) return;\s+if \(heardPlans\.current !== heardBefore\) \{\s+setLoad\(\(was\) => \(was\.kind === 'loaded' \? was : [^)]+\)\);\s+(?:\/\/.*\s+)?setAttempt\(\(n\) => n \+ 1\);\s+return;\s+\}\s+keepPlan/u,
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
