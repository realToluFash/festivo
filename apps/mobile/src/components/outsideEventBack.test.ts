import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const frame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');

describe('An outside event held over a screen (sc-113614)', () => {
  it('asks heldOverScreen whether the Overview keeps ‹', () => {
    expect(screen).toMatch(
      /const backs = outside == null \|\| area !== 'overview' \|\| heldOverScreen\(behind, chosen\);/u,
    );
  });

  it('opens a chosen event by chosenHref from the switcher and the not-found way back (sc-68438)', () => {
    expect(frame).toMatch(
      /onEvent=\{\(eventId\) => \{\s*closeSwitcher\(\);\s*leaveThen\(\(\) => router\.push\(chosenHref\(eventId\)\)\);/u,
    );
    expect(screen).toMatch(/router\.replace\(chosenHref\(away\.event\.id\)\)/u);
  });
});
