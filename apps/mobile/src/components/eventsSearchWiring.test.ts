import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const events = readFileSync(new URL('./EventsScreen.tsx', import.meta.url), 'utf8');
const listAndPage = readFileSync(new URL('./ListAndPage.tsx', import.meta.url), 'utf8');
const keyboard = readFileSync(new URL('./eventsSearchKeyboard.ts', import.meta.url), 'utf8');
const screen = readFileSync(new URL('./Screen.tsx', import.meta.url), 'utf8');

describe('Events Search with the keyboard open (sc-201410)', () => {
  it('uses the same keyboard condition for the phone navigation and Search position', () => {
    expect(events).toMatch(
      /const keyboardSearch\s*=[^;]+barAwayForSearch\(Platform\.OS, kind === 'phone', searchKeysUp\)/u,
    );
    expect(events).toMatch(/<AppFrame\b[\s\S]*?hidePhoneTabs=\{keyboardSearch\}/u);
    expect(events).toMatch(
      /useSearchAtTop\(\s*listScroll,\s*keyboardSearch \? searchBox : null,\s*typed,/u,
    );
  });

  it('gives the same list the measured scroll room and scroll ref', () => {
    expect(events).toMatch(
      /<ListAndPage\b[^>]*listScrollRef=\{listScroll\}[^>]*listContentStyle=\{[^>]*paddingBottom: searchRest\.covered[^>]*minHeight: searchRest\.minHeight/u,
    );
    expect(listAndPage).toMatch(
      /<ScrollColumn\b[^>]*contentContainerStyle=\{[^>]*listContentStyle[^>]*scrollRef=\{listScrollRef\}/u,
    );
  });

  it('gives portrait Search the full list height before the keyboard changes the layout', () => {
    expect(events).toMatch(
      /useSearchAtTop\([^)]*listHeightBeforeKeyboard[^)]*\)[\s\S]*?recordListLayout[\s\S]*?if \(Keyboard\.isVisible\(\)\) return;[\s\S]*?listHeightBeforeKeyboard\.current = \{ screenHeight, height \}/u,
    );
    expect(events).toContain(
      "onListLayout={Platform.OS === 'android' && kind === 'phone' ? recordListLayout : undefined}",
    );
    expect(listAndPage).toMatch(/<View\s+onLayout=\{onListLayout\}[\s\S]*?<ScrollColumn/u);
    expect(keyboard).toMatch(/searchRest\([^;]+fullHeight\)/u);
    expect(keyboard).toContain('listHeightBeforeKeyboard != null && screen.height >= screen.width');
  });

  it('updates the scroll room on keyboard resize without requesting another scroll', () => {
    expect(keyboard).toContain('if (top != null) resize.lift();');
    expect(keyboard).toContain('before == null ? before : { ...before, rest }');
    expect(keyboard).toContain('return on ? (position?.rest ?? null) : null;');
    expect(keyboard).toMatch(/scrollTo\([^;]+;\s*\}, \[on, brought, edit, list, reduced\]/u);
  });

  it('hides the list indicator along with the phone navigation', () => {
    expect(events).toMatch(/<ListAndPage\b[^>]*hideListScrollIndicator=\{keyboardSearch\}/u);
    expect(listAndPage).toMatch(
      /<ScrollColumn\b[^>]*hideScrollIndicator=\{hideListScrollIndicator\}/u,
    );
    expect(screen).toContain(
      'showsVerticalScrollIndicator: !hideScrollIndicator && underTabs === 0',
    );
  });
});
