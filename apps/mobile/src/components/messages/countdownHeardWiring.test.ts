import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const countdown = readFileSync(join('src', 'components', 'messages', 'Unsent.tsx'), 'utf8');

describe('the countdown heard again at 5, in the app (sc-166073)', () => {
  it('reads out "Sending in 5…" as its second passes 5, without moving focus', () => {
    expect(countdown).toMatch(
      /if \(heardAgain\(heardAt\.current, seconds, cancelled\.current\)\)\s*readOut\(t\('eventMessages\.sendingIn', \{ count: HEARD_AGAIN_AT \}\)\);/,
    );
  });

  it('stops it once Cancel is pressed', () => {
    expect(countdown).toMatch(/onPress=\{\(\) => \{\s*cancelled\.current = true;/);
  });
});
