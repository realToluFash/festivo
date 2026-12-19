import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const conversation = readFileSync(new URL('./PersonConversation.tsx', import.meta.url), 'utf8');

describe('The Messages guest reply with the keyboard open', () => {
  it('clears the keyboard for the scrollable transcript and the reply composer', () => {
    const pane = conversation.slice(
      conversation.indexOf('<KeysClear'),
      conversation.indexOf('</KeysClear>'),
    );

    const transcript = pane.slice(
      pane.indexOf('<ConversationScroll'),
      pane.indexOf('</ConversationScroll>'),
    );

    expect(pane).toContain('marginBottom: Math.max(insets.bottom, tokens.spaceLg)');
    expect(transcript).toContain('reply={reply}');
    expect(transcript).toContain('<NoticeStatus');
    expect(conversation).toMatch(
      /const reply\s*=[\s\S]*?<ReplyComposer[\s\S]*?return \(\s*<KeysClear/u,
    );
  });

  it('dismisses the answer keyboard before opening Change guest', () => {
    expect(conversation).toMatch(
      /label=\{t\('eventMessages\.changeGuest'\)\}\s+onPress=\{\(\) => \{\s+putKeysAway\(\);\s+setPicking\(/,
    );
  });
});
