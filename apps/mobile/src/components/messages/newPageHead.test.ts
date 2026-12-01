import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const page = messages.slice(messages.indexOf('function NewPage('));

describe('New message’s head (sc-32077, on qa’s #114591)', () => {
  it('draws its heading on the phone only, as the iPad’s lit list row names the pane', () => {
    expect(page).toMatch(
      /\{phone && \(\s*<Text ref=\{headRef\}[^>]*>\s*\{t\('eventMessages\.newMessage'\)\}/,
    );
  });

  it('keeps the heading out of the stream, so the keys coming up move only To', () => {
    const start = page.indexOf('<ScrollView\n');
    const stream = page.slice(start, page.indexOf('</ScrollView>', start));
    expect(stream).not.toContain('newMessage');
    expect(stream).toContain('{!toFixed && toHead}');
  });
});
