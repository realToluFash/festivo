import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { conversationContact } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

describe('person conversations', () => {
  it('uses the not-yet mark for the unmatched sender tag', () => {
    const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
    const row = page.slice(page.indexOf('const personItem ='), page.indexOf('const sectionOf ='));

    expect(row).toContain("tag={tag == null ? undefined : { kind: 'notyet', word: tag,");
  });

  it('keeps the composer after the list from the conversation text-size threshold on phones', () => {
    const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
    const list = page.slice(
      page.indexOf('<ScrollView style={styles.fill} contentContainerStyle={styles.phoneList}>'),
    );

    expect(page).toContain('const composerInList = conversationScrollsWhole(phone, fontScale);');
    expect(list).toMatch(
      /\{listColumn\}\s*\{composerInList && !followToFolded && \(\s*<View style=\{styles\.composerInList\}>\{mini\}<\/View>\s*\)\}\s*<\/ScrollView>\s*\{!composerInList && !followToFolded && <View style=\{styles\.phoneFoot\}>\{mini\}<\/View>\}/u,
    );
  });

  it('stacks guest rows with the full name, a two-line preview and the time below', () => {
    const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
    const row = readFileSync(
      join('src', 'components', 'messages', 'ConversationListRow.tsx'),
      'utf8',
    );

    expect(page).toContain("const stacked = composerInList && row.kind === 'guest';");
    expect(page).toMatch(/<ConversationListRow\s+title=\{title\}\s+stacked=\{stacked\}/u);
    expect(row).toContain(
      'if (!stacked) return <Row {...row} titleLines={1} line={line} value={time} />;',
    );
    const stacked = row.slice(row.indexOf('  return ('));
    expect(stacked).not.toContain('titleLines');
    expect(stacked).toMatch(/below=\{[\s\S]*numberOfLines=\{2\}[\s\S]*\{line\}[\s\S]*\{time\}/u);
  });

  it('puts the incoming channel mark before its channel name in a guest message', () => {
    const page = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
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
      const page = readFileSync(
        join('src', 'components', 'messages', 'PersonConversation.tsx'),
        'utf8',
      );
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
