import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const thread = readFileSync(join('src', 'components', 'messages', 'Thread.tsx'), 'utf8');
const host = thread.slice(
  thread.indexOf('export function HostMessage'),
  thread.indexOf('export function SentMessage'),
);
const sent = thread.slice(
  thread.indexOf('export function SentMessage'),
  thread.indexOf('function WhoItReached'),
);
const who = thread.slice(
  thread.indexOf('function WhoItReached'),
  thread.indexOf('export function CheckCard'),
);

describe('a sent message’s receipt, as the demo draws it (qa6’s #142083 on sc-3932)', () => {
  it('opens the line under the words with the page mark and On their page', () => {
    expect(host).toMatch(/<Bubble[^>]*onPage=\{onPage\}[^>]*\/>/);
    expect(thread).toContain('<MessageGlyph name="page" size={14} ink={INK2} />');
    expect(thread).toContain("{`${t('eventMessages.onTheirPage')} · ${line}`}");
  });

  it('puts Who it reached under either receipt label in the same right-aligned block', () => {
    expect(sent).toMatch(
      /<View style=\{styles\.right\}>[\s\S]*?\{message\.noRecipientsLeft\s*\? t\('eventMessages\.noRecipientsLeft'\)\s*: t\('eventMessages\.reached', counts\)\}\s*<\/Text>\s*<WhoItReached onWho=\{onWho\} \/>\s*<\/View>/,
    );
  });

  it('wraps the text action, which keeps to its own start, in a box the column ends against', () => {
    expect(who).toMatch(/<View>\s*<TextAction/);
  });
});
