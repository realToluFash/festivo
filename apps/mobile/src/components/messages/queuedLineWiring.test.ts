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

describe('once its ten seconds end, the app says a message is queued (sc-161763)', () => {
  it('draws Message queued with the info mark, as the demo’s StatusLine, with whom it goes to', () => {
    expect(queued).toContain("t('eventMessages.queued', { count })");
    expect(queued).toContain('<StatusLine words={words} />');
  });

  it('says it once, after the bubble that took the focus at 0, without moving the focus', () => {
    expect(queued).toMatch(
      /if \(sayQueued\(id\)\)\s*readOut\(words, takesFocus\(id\) \? \{ afterMs: AFTER_THE_MESSAGE_MS \} : undefined\);/,
    );
    expect(queued).not.toContain('moveScreenReaderFocus');
  });

  it('draws it under Sending… as the countdown reaches 0, for New, a follow-up and Send now alike', () => {
    expect(countdown).toMatch(
      /if \(counted\)\s*return \(\s*<>\s*<SendingLine words=\{t\('eventMessages\.sending'\)\} \/>\s*\{!cancelOut && <QueuedLine id=\{id\} count=\{people\} \/>\}/,
    );
    expect(page.match(/<CountingOn\s+message=\{\w+\}\s+people=\{/g)).toHaveLength(4);
    expect(page).toContain(
      "const people = draft.step.kind === 'check' ? draft.step.check.people : 0;",
    );
  });

  it('draws none after a Cancel that stops it: a held countdown never reads Sending…, and only Sending… draws it', () => {
    expect(countdown.match(/<QueuedLine/g)).toHaveLength(1);
    expect(countdown).toMatch(
      /if \(!wentOver\.current && now\.sending\) \{[\s\S]*?setCounted\(true\);/,
    );
  });

  it('holds it back while a Cancel’s answer is out, so a slow Cancel that stops the message has said none', () => {
    expect(page).toMatch(/stopping\.current = true;\s*setCancelOut\(id\);/);
    expect(page).toMatch(/\.finally\(\(\) => \{\s*if \(!stop\) setCancelOut\(null\);/);
    expect(page.match(/cancelOut=\{cancelOut === (\w+)\.id\}/g)).toHaveLength(4);
    expect(countingOn).toContain('cancelOut={cancelOut}');
  });

  it('keeps holding it after a Cancel that stopped the message, until that row is sent now again', () => {
    expect(page).toMatch(
      /let stop = true;\s*cancelAnswered\([\s\S]*?\(\) => stopped\(message, id\),/,
    );
    expect(page).toContain('stop = after.stopped;');
    expect(page).toMatch(
      /\(\) => \{\s*setCancelOut\(\(was\) => \(was === id \? null : was\)\);\s*setSendNow\(null\);/,
    );
  });

  it('keeps it under a message that went after a Cancel that did not stop it', () => {
    expect(countingOn).toMatch(
      /mine\?\.line === 'went' \? \(\s*<>\s*<SendingLine[^>]*\/>\s*<QueuedLine id=\{message\.id\} count=\{people\} \/>/,
    );
  });

  it('draws it under a sending message only when its countdown ran here, between Sending… and a not-cancelled line', () => {
    expect(countdown).toMatch(/useEffect\(\(\) => \{\s*countdownHere\(id\);/);
    expect(sentMessage).toMatch(
      /<SendingLine[\s\S]*?\{message\.sending && queuedHere\(id\) && \(?\s*<QueuedLine[\s\S]*?\{message\.sending \? \(\s*notCancelled/,
    );
  });

  it('forgets it when Messages is left, so coming back says none', () => {
    expect(page).toContain('useEffect(() => forgetQueued, []);');
  });

  it('draws no Who it reached while a message sends: it comes with the receipt once it reads as sent', () => {
    expect(sentMessage.match(/<WhoItReached/g)).toHaveLength(1);
    expect(sentMessage).toMatch(
      /\{message\.sending \? \(\s*notCancelled\s*\) : \(\s*<View style=\{styles\.right\}>[\s\S]*?<ReachBar[\s\S]*?<WhoItReached onWho=\{onWho\} \/>/,
    );
  });
});
