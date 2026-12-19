import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { answerCap, composerInView, conversationScrollsWhole } from './conversationScrollRules.ts';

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
  it('reaches the whole page over the side padding the bar pulls itself out by', () => {
    const scroll = readFileSync(new URL('./ConversationScroll.tsx', import.meta.url), 'utf8');
    expect(scroll).toContain('whole && styles.reach');
    expect(scroll).toContain('reach: { marginHorizontal: -CONVERSATION_SIDE }');
    expect(scroll).toMatch(/whole: \{[^}]*paddingHorizontal: CONVERSATION_SIDE,/u);

    for (const screen of [
      './PersonConversation.tsx',
      '../../demo/conversationTextSize/ConversationTextSizeScreen.tsx',
    ]) {
      const source = readFileSync(new URL(screen, import.meta.url), 'utf8');
      expect(source).toContain('paddingLeft: insets.left + CONVERSATION_SIDE');
      expect(source).toContain('paddingRight: insets.right + CONVERSATION_SIDE');
      expect(source).toContain('phoneHead: { marginHorizontal: -CONVERSATION_SIDE }');
    }
  });
});

describe('composerInView', () => {
  it('brings a composer that has grown past the keys back to the foot of what is shown', () => {
    expect(composerInView({ y: 900, height: 200 }, 300, 760)).toBe(810);
  });

  it('leaves the scroll where it is while the composer is in view', () => {
    expect(composerInView({ y: 900, height: 100 }, 300, 760)).toBeNull();
  });

  it('brings it back after scrolling up to the header with the keys still up', () => {
    expect(composerInView({ y: 900, height: 100 }, 300, 0)).toBe(710);
  });
});

describe('answerCap', () => {
  it('keeps the pinned field at its own cap', () => {
    expect(answerCap(false, true, 300, 44)).toBe(140);
  });

  it('lets the field grow with its draft in the one scroll while the keys are down', () => {
    expect(answerCap(true, false, 300, 44)).toBeUndefined();
  });

  it('caps the field to the room above the keys while typing in the one scroll', () => {
    expect(answerCap(true, true, 300, 44)).toBe(252);
    expect(answerCap(true, true, 60, 44)).toBe(44);
  });
});
