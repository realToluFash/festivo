import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { conversationScrollsWhole } from './conversationScrollRules.ts';

describe('conversationScrollsWhole', () => {
  it('uses one scroll on phones starting at 1.35×', () => {
    expect(conversationScrollsWhole(true, 1.349)).toBe(false);
    expect(conversationScrollsWhole(true, 1.35)).toBe(true);
  });

  it('keeps the header and reply pinned on tablets at the largest text size', () => {
    expect(conversationScrollsWhole(false, 3.571)).toBe(false);
  });
});

describe('ConversationScroll', () => {
  it('settles the pinned transcript after viewport or content layout until the host scrolls', () => {
    const scroll = readFileSync(new URL('./ConversationScroll.tsx', import.meta.url), 'utf8');

    expect(scroll).toMatch(/viewport\.current = event\.nativeEvent\.layout\.height;\s*land\(\)/u);
    expect(scroll).toContain('onContentSizeChange={land}');
    expect(scroll).toMatch(
      /afterMount\(\(\) => \{\s*cancelLanding\.current = null;\s*if \(initialPositionKept\.current \|\| scroll\.current == null\) return;/u,
    );
    expect(scroll).toMatch(
      /onScrollBeginDrag=\{\(\) => \{\s*initialPositionKept\.current = true;/u,
    );
    expect(scroll).toContain('scroll.current.scrollToEnd({ animated: false });');
  });
});
