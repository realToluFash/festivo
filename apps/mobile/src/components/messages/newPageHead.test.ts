import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const page = messages.slice(messages.indexOf('function NewPage('));

describe('New message’s head (sc-32077, on ux’s #117841 on sc-93683)', () => {
  it('is one bar on the phone, ‹ Messages with New message beside it, as the iPad’s lit list row names the pane', () => {
    const bar = page.slice(page.indexOf('const bar = phone ?'), page.indexOf('const whole ='));
    expect(bar).toContain("<Back label={t('eventNav.messages')} onPress={onBack}");
    expect(bar).toMatch(
      /<Text ref=\{headRef\} size=\{17\} weight="bold"[^>]*>\s*\{t\('eventMessages\.newMessage'\)\}/,
    );
    expect(page.match(/eventMessages\.newMessage/g)).toHaveLength(1);
  });

  it('heads the preview as it heads the writing, both drawn whole', () => {
    expect(page).toContain('if (preview != null)\n    return whole(');
    expect(page).toContain('return whole(\n    <KeysClear');
  });

  it('takes the frame’s bell, title and tab bar away while it shows', () => {
    expect(messages).toContain("const ownBar = phone && open?.kind === 'new';");
    expect(screen).toContain('ownChrome={phone && messages && messagesBack?.ownBar === true}');
  });

  it('keeps the heading out of the stream, so the keys coming up move only To', () => {
    const start = page.indexOf('<ScrollView\n');
    const stream = page.slice(start, page.indexOf('</ScrollView>', start));
    expect(stream).not.toContain('newMessage');
    expect(stream).toContain('{!toFixed && toHead}');
  });
});
