import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (file: string) => readFileSync(join('src', 'demo', 'messages', file), 'utf8');

describe('on a phone the Cancelled banner sits under the nav bar (sc-186625)', () => {
  it('places the banner from where the pushed conversation’s nav bar ends', () => {
    const screen = source('MessagesScreen.tsx');
    const bar = readFileSync(join('src', 'components', 'messages', 'PhoneBar.tsx'), 'utf8');

    expect(screen).toMatch(/<PhoneBar\b[^>]*onBottom=\{barScrolls \? scrollsAway : onNavBottom\}/u);
    expect(bar).toMatch(/onBottom\?\.\(y \+ height\);/u);
    expect(bar).toMatch(/useEffect\(\(\) => \(\) => onBottom\?\.\(null\), \[onBottom\]\);/u);
    expect(screen).toMatch(
      /<TopToast\s+words=\{m\.told\}\s+under=\{m\.open != null && m\.open\.kind !== 'reached' \? navBottom : null\}/u,
    );
  });

  it('falls back to the top of the phone only where there is no nav bar under it', () => {
    expect(source('MessagesOverlays.tsx')).toMatch(
      /top: \(under \?\? insets\.top\) \+ tokens\.spaceXxs/u,
    );
  });
});
