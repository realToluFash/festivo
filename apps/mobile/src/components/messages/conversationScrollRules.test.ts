import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  answerCap,
  composerInView,
  conversationScrollsWhole,
  fullWindow,
  pinnedAnswerCap,
  transcriptLineRoom,
} from './conversationScrollRules.ts';

describe('conversationScrollsWhole', () => {
  it('uses one scroll on phones starting at 1.35×', () => {
    expect(conversationScrollsWhole(true, 1.349)).toBe(false);
    expect(conversationScrollsWhole(true, 1.35)).toBe(true);
  });

  it('keeps the header and reply pinned on tablets at the largest text size', () => {
    expect(conversationScrollsWhole(false, 3.571)).toBe(false);
  });

  it('uses one scroll at every size on a phone under 660 tall in portrait (sc-193359)', () => {
    expect(conversationScrollsWhole(true, 1, { width: 360, height: 640 })).toBe(true);
    expect(conversationScrollsWhole(true, 1, { width: 360, height: 659 })).toBe(true);
    expect(conversationScrollsWhole(true, 1, { width: 360, height: 660 })).toBe(false);
    expect(conversationScrollsWhole(true, 1, { width: 375, height: 667 })).toBe(false);
  });

  it('leaves a short phone on its side, and a tablet, to the text size', () => {
    expect(conversationScrollsWhole(true, 1, { width: 640, height: 360 })).toBe(false);
    expect(conversationScrollsWhole(false, 1, { width: 600, height: 640 })).toBe(false);
  });
});

describe('fullWindow', () => {
  it('reads an Android phone by its screen, before the status and navigation bars', () => {
    const window = { width: 360, height: 668 };
    const screen = { width: 360, height: 740 };

    expect(fullWindow('android', window, screen)).toEqual(screen);
    expect(conversationScrollsWhole(true, 1, fullWindow('android', window, screen))).toBe(false);
  });

  it('reads an iPhone by its window, which already runs under the bars', () => {
    const window = { width: 375, height: 667 };

    expect(fullWindow('ios', window, { width: 375, height: 667 })).toEqual(window);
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

describe('pinnedAnswerCap', () => {
  it('is 140 with the keys down', () => {
    expect(pinnedAnswerCap(false, 60, 'ios', 1)).toBe(140);
  });

  it('is 140 with the keys up when the room above them allows it', () => {
    expect(pinnedAnswerCap(true, 400, 'ios', 1)).toBe(140);
  });

  it('leaves a full transcript line, 43, above the field with the keys up', () => {
    expect(pinnedAnswerCap(true, 150, 'ios', 1)).toBe(107);
    expect(pinnedAnswerCap(true, 150, 'android', 1)).toBe(107);
  });

  it('never goes under one line, so Send keeps its 44', () => {
    expect(pinnedAnswerCap(true, 62, 'ios', 1)).toBe(44);
  });

  it('keeps 140 until the room is measured', () => {
    expect(pinnedAnswerCap(true, 0, 'ios', 1)).toBe(140);
  });
});

describe('transcriptLineRoom', () => {
  it('is a 23 line and 10 above and below it at the default size', () => {
    expect(transcriptLineRoom('ios', 1)).toBe(43);
    expect(transcriptLineRoom('android', 1)).toBe(43);
  });

  it('grows with the line Text draws at a larger size', () => {
    expect(transcriptLineRoom('ios', 1.35)).toBe(51);
    expect(transcriptLineRoom('android', 1.5)).toBeLessThan(transcriptLineRoom('ios', 1.5));
  });
});
