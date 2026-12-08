import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'MyNightScreen.tsx'), 'utf8');

describe('Your night once the API no longer answers (sc-3918)', () => {
  it('leaves only while it is the screen on top, so Who is here above it is not the one popped', () => {
    expect(screen).toMatch(
      /useFocusEffect\(\s*useCallback\(\(\) => \{\s*if \(seen\.kind === 'gone'\) onBack\(\);/u,
    );
    expect(screen).not.toMatch(/useEffect\(\(\) => \{\s*if \(seen\.kind === 'gone'\)/u);
  });
});

describe('Your night when Who is here above it closes (sc-102659)', () => {
  it('reads again as it comes back on top, so a lead just lost shows at once', () => {
    expect(screen).toMatch(
      /useFocusEffect\(\s*useCallback\(\(\) => \{\s*if \(focusedBefore\.current\) again\(\);\s*focusedBefore\.current = true;\s*\}, \[again\]\),/u,
    );
    expect(screen).toMatch(
      /const again = useCallback\(\(\) => setRound\(\(n\) => n \+ 1\), \[\]\);/u,
    );
  });
});
