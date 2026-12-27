import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { listEndRoom } from './listEndRoom.ts';

// The floating tab bar's clearance, `phoneTabBarClearance`: 64 + 30 over a 34 inset, 64 + 12 on an SE.
const IPHONE = 94;
const SE = 76;

describe('the room under a phone Messages list’s last row (sc-196444)', () => {
  it('clears the pinned composer and the tab bar by 16 each on a 390 × 844 iPhone', () => {
    expect(listEndRoom(IPHONE, 116)).toBe(242);
  });

  it('grows with the composer as drawn, when To wraps', () => {
    expect(listEndRoom(IPHONE, 140)).toBe(266);
  });

  it('ends 16 above the tab bar when the composer follows the last row', () => {
    expect(listEndRoom(IPHONE, null)).toBe(110);
    expect(listEndRoom(SE, null)).toBe(92);
  });

  it('is the SE’s 224 with the composer pinned', () => {
    expect(listEndRoom(SE, 116)).toBe(224);
  });
});

describe('the phone Messages list is wired to its end room (sc-196444)', () => {
  const source = (...file: string[]) => readFileSync(join('src', 'components', ...file), 'utf8');

  it('pads the list’s end by the bar’s reach and the pinned composer', () => {
    const page = source('messages', 'EventMessages.tsx');

    expect(page).toMatch(/const underTabs = useUnderTabs\(\);/u);
    expect(page).toMatch(
      /<ScrollView\s+style=\{styles\.fill\}\s+contentContainerStyle=\{\[\s*styles\.phoneList,\s*\{ paddingBottom: listEndRoom\(underTabs, pinsComposer \? pinnedHeight : null\) \},\s*\]\}/u,
    );
  });

  it('runs the event’s Messages list under the tab bar on a phone', () => {
    expect(source('EventScreen.tsx')).toMatch(/underTabs: phone && messages,/u);
  });
});
