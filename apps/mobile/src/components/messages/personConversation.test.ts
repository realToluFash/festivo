import { readFileSync } from 'node:fs';

import { conversationContact } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

describe('person conversations', () => {
  it('uses the not-yet mark for the unmatched sender tag', () => {
    const page = readFileSync(new URL('./EventMessages.tsx', import.meta.url), 'utf8');
    const row = page.slice(page.indexOf('const personItem ='), page.indexOf('const sectionOf ='));

    expect(row).toContain("tag={tag == null ? undefined : { kind: 'notyet', word: tag,");
  });

  it('puts the incoming channel mark before its channel name in a guest message', () => {
    const page = readFileSync(new URL('./PersonConversation.tsx', import.meta.url), 'utf8');
    const bubble = page.slice(page.indexOf("item.type === 'theirs' ? styles.left : styles.right"));
    const meta = bubble.slice(
      bubble.indexOf('<View style={[styles.meta'),
      bubble.indexOf('.join('),
    );

    expect(meta).toMatch(
      /<WhereMark\s+where=\{\s*item\.type === 'answer'\s*\? 'page'\s*:\s*item\.channel === 'whatsapp'\s*\? 'wa'\s*:\s*item\.channel\s*\}[\s\S]*?\/>[\s\S]*?channelWord\(item\.channel, t\)/,
    );
  });

  it.each([
    { address: '+447700900412', line: '+44 7700 900412' },
    { address: null, line: null },
  ])(
    'shows the Change guest sender line only for a visible number ($address)',
    ({ address, line }) => {
      const page = readFileSync(new URL('./PersonConversation.tsx', import.meta.url), 'utf8');
      const picker = page.slice(page.indexOf('<MatchGuest'), page.indexOf('function MatchGuest'));
      const body = page.slice(page.indexOf('function MatchGuest'));

      expect(picker).toMatch(
        /address=\{sender \? name : conversationContact\(moved\?\.address\)\}/,
      );
      expect(body).toMatch(
        /address != null \? \(\s*<Text[^>]*>\s*\{address\}\s*<\/Text>\s*\) : null/,
      );
      expect(conversationContact(address)).toBe(line);
    },
  );
});
