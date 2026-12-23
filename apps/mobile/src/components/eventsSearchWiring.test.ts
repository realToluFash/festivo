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
      /useSearchAtTop\(\s*listScroll,\s*keyboardSearch \? searchBox : null,\s*typed[,) ]/u,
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

  it('keeps the portrait Search viewport fixed before and during keyboard focus', () => {
    expect(events).toMatch(
      /const searchPadsForKeyboard\s*=\s*canSearch && Platform\.OS === 'android' && kind === 'phone' && frame\.height >= frame\.width;/u,
    );
    expect(events).toMatch(/<ListAndPage\b[^>]*avoidKeyboard=\{!searchPadsForKeyboard\}/u);
    expect(listAndPage).toMatch(/<Screen\b[^>]*avoidKeyboard=\{avoidKeyboard\}/u);
    expect(screen).toContain(
      '(avoidKeyboard && LIFT.avoid != null) || docked != null ? keysCover : 0',
    );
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
