import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const countdown = read('Unsent.tsx');
const between = (text: string, from: string, to: string) =>
  text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const queued = between(thread, 'export function QueuedLine', 'export function sentLine');
const sentMessage = between(thread, 'export function SentMessage', 'function WhoItReached');
const countingOn = between(page, 'function CountingOn', 'export function EventMessages');

describe('the app says a message is queued once Soirely is sending it (sc-161763, sc-165308)', () => {
  it('draws Message queued with the info mark, as the demo’s StatusLine, with whom it goes to', () => {
    expect(queued).toContain("t('eventMessages.queued', { count })");
    expect(queued).toContain('<StatusLine words={words} />');
    expect(sentMessage).toContain('count={message.people ?? counts.total}');
  });

  it('draws the line as it is said, once, after the bubble that took the focus at 0, without moving the focus', () => {
    expect(queued).toMatch(/useState\(\(\) => queuedSaid\(id\)\)/);
    expect(queued).toMatch(
      /readOut\(words, \{\s*\.\.\.\(takesFocus\(id\) \? \{ afterMs: AFTER_THE_MESSAGE_MS \} : \{\}\),\s*onSaid: \(\) => \{\s*sayQueued\(id\);\s*setShown\(true\);/,
    );
    expect(queued).toContain('return shown ? <StatusLine words={words} /> : null;');
    expect(queued).not.toContain('moveScreenReaderFocus');
  });

  it('reads Sending… alone at the screen’s 0, while the message still reads as counting down', () => {
    expect(countdown).toMatch(
      /if \(counted\) return <SendingLine words=\{t\('eventMessages\.sending'\)\} \/>;/,
    );
    expect(countdown).not.toContain('<QueuedLine');
    expect(page.match(/<CountingOn\s+message=\{\w+\}\s+missed=\{/g)).toHaveLength(4);
  });

  it('draws it only under a message that reads as sent, so none after a Cancel that stops it or for one that never goes', () => {
    expect(page).not.toContain('<QueuedLine');
    expect(countingOn).toMatch(
      /mine\?\.line === 'went' \? \(\s*<SendingLine words=\{t\('eventMessages\.sending'\)\} \/>\s*\) : \(/,
    );
    expect(page).toMatch(/countingDown\(one\) \? \(\s*<CountingOn[\s\S]*?\) : \(\s*<SentMessage/);
    expect(page).toMatch(/unsent\(one\.state\) \? \(\s*<UnsentHere/);
  });

  it('draws it under a sending message only when its countdown ran here, between Sending… and a not-cancelled line', () => {
    expect(countdown).toMatch(/useEffect\(\(\) => \{\s*countdownHere\(counting\.current\);/);
    expect(sentMessage).toMatch(
      /<SendingLine[\s\S]*?\{sending && queuedHere\(id\) && \(?\s*<QueuedLine[\s\S]*?\{sending \? \(\s*notCancelled/,
    );
  });

  it('holds a message already done as it reads as sent as sending, its line drawn, until that line is said', () => {
    expect(sentMessage).toContain(
      'const [telling, setTelling] = useState(() => heldAsSending(id));',
    );
    expect(sentMessage).toContain('const sending = message.sending || telling;');
    expect(sentMessage).toContain('onSaid={() => setTold(true)}');
    expect(sentMessage).toContain('return releaseOnceSaid(() => setTelling(false));');
  });

  it('forgets it when Messages is left, so coming back says none', () => {
    expect(page).toContain('useEffect(() => forgetQueued, []);');
  });

  it('forgets it when its conversation is left, so opening it again once done shows the receipt', () => {
    expect(page).toContain("const lit = open?.kind === 'reached' ? open.of : openId;");
    expect(page).toContain('useEffect(() => forgetQueued, [lit]);');
  });

  it('draws no Who it reached while a message sends: it comes with the receipt once it reads as sent', () => {
    expect(sentMessage.match(/<WhoItReached/g)).toHaveLength(1);
    expect(sentMessage).toMatch(
      /\{sending \? \(\s*notCancelled\s*\) : \(\s*<View style=\{styles\.right\}>[\s\S]*?<ReachBar[\s\S]*?<WhoItReached onWho=\{onWho\} \/>/,
    );
  });
});
