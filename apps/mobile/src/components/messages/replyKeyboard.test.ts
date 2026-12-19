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

  it('keeps the line being typed and Send above the keys in the one scroll (sc-193359)', () => {
    expect(conversation).toContain('const typing = answering && keysUp;');
    expect(conversation).toContain('cap={answerCap(whole, typing, viewport, tokens.sizeHit)}');
    expect(conversation).toContain('onFocusChange={setAnswering}');
    expect(conversation).toMatch(
      /<ConversationScroll\s+whole=\{whole\}\s+typing=\{typing\}\s+viewport=\{setViewport\}/u,
    );
    expect(conversation).toContain('above={phone ? tokens.spaceSm : 0}');
  });
});
