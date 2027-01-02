import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const holdTop = readFileSync(join('src', 'demo', 'messages', 'HoldTop.tsx'), 'utf8');

describe('On a phone on its side the check opens at its top as Send puts the keys away (sc-199878, qa3 #200358)', () => {
  it('puts the page back to its top and settles the held check once the page stops scrolling', () => {
    expect(screen).toMatch(
      /useLayoutEffect\(\(\) => \{\s*if \(!onePage\) \{\s*page\.current\?\.scrollTo\(\{ y: 0, animated: false \}\);\s*settleHeld\(\);\s*\}\s*\}, \[onePage, settleHeld\]\);/u,
    );
  });

  it('keeps the page reset out of the effect that re-settles the page, so toEnd never resets it (#8012)', () => {
    expect(screen).toMatch(/\}, \[onePage, composerOnPage, miniOnPage, refusals, settlePage\]\);/u);
  });

  it('lets the page shrink back to the screen once the keys go, so the check scrolls to its actions (qa3 #200588)', () => {
    expect(screen).toContain('contentContainerStyle={onePage ? styles.page : styles.pageHeld}');
    expect(screen).toMatch(/pageHeld: \{ flex: 1, flexShrink: 1 \}/u);
  });

  it('settles the held check from the same rule as its layout does', () => {
    expect(holdTop).toMatch(
      /return \{\s*hold,\s*onLayout,\s*onContentSizeChange,\s*onFootFocus,\s*onFootBlur,\s*settle,\s*keep,\s*resume,\s*endTyping,\s*\};/u,
    );
  });

  it('measures the landscape follow-up check on the page that receives the drag', () => {
    expect(screen).toContain(
      'const onePage = composerOnPage || whole || checkOnPage || sendOnPage || stopOnPage || miniOnPage;',
    );
    expect(screen).toContain('value={checkOnPage || stopRefused ? heldPage.hold : held.hold}');
    expect(screen).toContain('heldPage.keep();');
    expect(holdTop).toContain('paused.current.on || (kept.current && !writing.current)');
  });
});
