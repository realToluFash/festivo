import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');
const phone = screen.slice(
  screen.indexOf('function PhoneConversation('),
  screen.indexOf('function PaneConversation('),
);

describe('a guest conversation on a phone at large text is the product’s one scroll (sc-191235, #195740)', () => {
  it('chooses it by the product’s rule, from the window held before the keys came up', () => {
    expect(phone).toContain(
      "const whole = open.kind === 'guest' && conversationScrollsWhole(true, fontScale, heldWindow);",
    );
    expect(phone).toContain(
      "const fullSize = fullWindow(Platform.OS, { width, height }, Dimensions.get('screen'));",
    );
    expect(phone).toMatch(
      /if \(!keysUp && \(heldWindow\.width !== fullSize\.width \|\| heldWindow\.height !== fullSize\.height\)\)\s+setHeldWindow\(fullSize\)/u,
    );
  });

  it('scrolls the bar, the transcript and Write your answer together', () => {
    expect(phone).toContain('{!barScrolls && bar}');
    expect(phone).toContain('{barScrolls && bar}');
    expect(phone.indexOf('{barScrolls && bar}')).toBeGreaterThan(phone.indexOf('ref={page}'));
    expect(phone.indexOf('{barScrolls && bar}')).toBeLessThan(phone.indexOf('ref={stream}'));
    expect(phone.indexOf('{parts.foot}')).toBeGreaterThan(phone.indexOf('ref={stream}'));
  });

  it('opens a conversation a tap ends at its reply, any other above the foot', () => {
    expect(conversation).toContain(
      'openAtReply: taps != null && (doneLine || (before == null && answer == null)),',
    );
    expect(phone).toContain('const toFoot = whole && !keysUp && parts.openAtReply !== true;');
    expect(phone).toContain(
      'if (toFoot) page.current?.scrollTo({ y: Math.max(0, footAt - height), animated: false });',
    );
  });

  it('brings Write your answer above the keys as they come up, and keeps the place as they go', () => {
    expect(phone).toMatch(
      /if \(wholeTyping\) \{\s+pageView\.current\.kept = false;\s+settlePage\(\);\s+\} else if \(typedBefore\.current\) pageView\.current\.kept = true;/u,
    );
  });
});
