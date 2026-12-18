import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const conversation = readFileSync(new URL('./PersonConversation.tsx', import.meta.url), 'utf8');

describe('The Messages guest reply with the keyboard open', () => {
  it('clears the keyboard for the scrollable transcript and the reply composer', () => {
    const pane = conversation.slice(
      conversation.indexOf('<KeysClear'),
      conversation.indexOf('</KeysClear>'),
    );

    const transcript = pane.slice(pane.indexOf('<ScrollView'), pane.indexOf('</ScrollView>'));
    const footer = pane.slice(pane.indexOf('</ScrollView>'));

    expect(transcript).toContain('keyboardShouldPersistTaps="handled"');
    expect(transcript).toContain('<NoticeStatus');
    expect(footer).toContain('<ReplyComposer');
  });

  it('dismisses the answer keyboard before opening Change guest', () => {
    expect(conversation).toMatch(
      /label=\{t\('eventMessages\.changeGuest'\)\}\s+onPress=\{\(\) => \{\s+putKeysAway\(\);\s+setPicking\(/,
    );
  });
});
