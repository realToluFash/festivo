import { readFileSync } from 'node:fs';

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
});
