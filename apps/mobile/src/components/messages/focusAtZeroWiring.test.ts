import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const countdown = read('Unsent.tsx');
const bubble = thread.slice(
  thread.indexOf('export function Bubble'),
  thread.indexOf('type ReachPart'),
);

describe('at 0, the screen reader’s focus on Cancel goes to the message, in the app (sc-147622)', () => {
  it('asks where the screen reader’s focus is only while one is on', () => {
    expect(countdown).toContain('const reading = useScreenReaderOn();');
    expect(countdown).toMatch(
      /if \(!reading \|\| countdownFocus != null\) return undefined;[\s\S]*?screenReaderHolds\(cancel\.current\)/,
    );
  });

  it('hands it to the message when the Cancel goes before this device’s 0 because the message went', () => {
    expect(countdown).toMatch(
      /\(\) => \(\) => \{\s*if \(!wentOver\.current && !end\.current\.quiet\) cancelWent\(id, holds\.current\);\s*\}/,
    );
  });

  it('hands it to the message once, at 0, not again when the countdown goes after it', () => {
    expect(countdown).toMatch(
      /if \(!wentOver\.current && now\.sending\) \{\s*wentOver\.current = true;\s*if \(!end\.current\.quiet\) \{\s*cancelWent\(counting\.current\.id, holds\.current\);/,
    );
  });

  it('restores the words and focuses the field after cancelling a follow-up with recipients left', () => {
    const followUp = page
      .split('const stopped =')[1]
      ?.split('} else if (snapshot.follows != null) {')[1]
      ?.split('} else {')[0];
    expect(followUp).toMatch(
      /const returned: Draft = \{[^;]*message: backInTheBox\([^;]*follows: \{ id: follows,[^;]*\};/,
    );
    expect(followUp).toMatch(
      /if \(!here\) \{[^}]*return;\s*\}[\s\S]*?setDraft\(returned\);\s*if \(recipients === 0\) \{[^}]*moveScreenReaderFocus\(headRef\.current\)[^}]*return;\s*\}\s*setTimeout\(\(\) => focusField\(bodyRef\.current\), SETTLED_MS\);/,
    );
  });

  it('puts it on the bubble, one place that says the words, without bringing the keys up', () => {
    expect(bubble).toMatch(
      /if \(takesFocus\(focusId\)\) moveScreenReaderFocus\(bubble\.current\);/,
    );
    expect(bubble).toContain('return watchFocusAtZero(take);');
    expect(bubble).toMatch(/ref=\{bubble\}\s*accessible/);
    expect(bubble).not.toContain('.focus()');
  });

  it('keeps one bubble from the countdown to sent, so the focus on it is not moved again', () => {
    const host = thread.slice(
      thread.indexOf('export function HostMessage'),
      thread.indexOf('export function SentMessage'),
    );
    expect(host).toMatch(
      /<View style=\{onPage \? styles\.stream : styles\.counting\}>\s*<Bubble[^>]*focusId=\{id\}[^>]*\/>\s*\{children\}/,
    );
    expect(page).not.toContain('<Bubble');
    for (const id of ['pendingNew', 'shown', 'one', 'pendingFollow']) {
      expect(page.match(new RegExp(`<HostMessage\\s+id=\\{${id}\\.id\\}`, 'g'))).toHaveLength(1);
    }
    expect(
      page.match(
        /countingDown\((one|shown)\) \? \(\s*<CountingOn[\s\S]*?\) : \(\s*\(resendOf\((one|shown)\) \?\? \(\s*<SentMessage/g,
      ),
    ).toHaveLength(2);
  });

  it('keys the waiting and loaded message bubbles by message ID so the bubble stays', () => {
    expect(page).toMatch(
      /pendingNew != null \? \(\s*<>\s*<HostMessage\s+id=\{pendingNew\.id\}\s+key=\{pendingNew\.id\}/,
    );
    const loadedMessage = page
      .split(") : open.kind === 'message' ? (")[1]
      ?.split('{!countingDown(shown) && followStream}')[0];
    expect(loadedMessage).toMatch(
      /^\s*<>\s*\{shown\.changePreview != null && \([\s\S]*?\)\}\s*\{shown\.kind === 'change' && shown\.message\.trim\(\) === '' \? \(\s*shownProgress\s*\) : \(\s*<HostMessage\s+id=\{shown\.id\}\s+key=\{shown\.id\}/,
    );
  });

  it('keys the follow-up waiting on the list as the list’s will be, in the same list, so its bubble stays', () => {
    expect(page).toMatch(
      /\{\[\s*\.\.\.shownFollowUps\.map\(\(one, index\) => \(\s*<Fragment key=\{one\.id\}>/,
    );
    expect(page).toMatch(
      /pendingFollow != null && \(\s*<Fragment key=\{pendingFollow\.id\}>\s*\{dayRuleBefore[^}]+\}\s*<FollowLine count=\{followPeople\} \/>\s*<HostMessage/,
    );
  });

  it('settles it once the message reads as sent', () => {
    const parts = thread.slice(thread.indexOf('export function SentMessage'));
    expect(parts).toMatch(/if \(!sending\) focusSettled\(id\);/);
  });

  it('says It went after the message, not instead of it', () => {
    expect(thread).toContain(
      'readOut(words, takesFocus(id) ? { afterMs: AFTER_THE_MESSAGE_MS } : undefined);',
    );
  });

  it('forgets it when Messages is left', () => {
    expect(page).toContain('useEffect(() => forgetFocusAtZero, []);');
  });
});
