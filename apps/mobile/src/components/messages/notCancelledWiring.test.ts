import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const countdown = read('Unsent.tsx');
const stop = page.slice(page.indexOf('const stopCountdown ='), page.indexOf('const stopped ='));

describe('a Cancel that did not stop it, in the app (sc-134174)', () => {
  it('keeps the countdown and its Cancel after a refused Cancel, with the line under it', () => {
    expect(stop).toContain('const after = afterRefusal(was, id, error, over);');
    expect(stop).toMatch(
      /if \(after\.stopped\) return stopped\(message, id\);\s*setMissed\(after\.missed\);/,
    );
    expect(page).toMatch(
      /<CountdownLine[\s\S]*?onCancel=\{onCancel\}[\s\S]*?\/>\s*\)\}\s*\{mine != null && <NotCancelledLine/,
    );
  });

  it('says It went, never the connection, when the wait ends with the ten seconds over, and checks Soirely did not stop it after all (sc-151896)', () => {
    expect(stop).toMatch(
      /holdCountdown\(counting, null\);\s*const over = countdownRunOut\(counting\);/,
    );
    expect(stop).toMatch(/setMissed\(after\.missed\);\s*if \(over\) readWent\(message, id\);/);
    expect(
      page.match(/stopCountdown\((null|one|shown), (sent|one|pendingFollow|shown)\)/g),
    ).toHaveLength(4);
  });

  it('puts every countdown on the screen through the one with the line', () => {
    expect(page.match(/<CountingOn\b/g)).toHaveLength(4);
    expect(page.match(/<CountdownLine\b/g)).toHaveLength(1);
  });

  it('gives a Cancel Soirely never answers a time limit, so it ends as an offline one (qa #138171)', () => {
    expect(stop).toContain(
      'cancelAnswered(gate.write(() => api.stopGuestMessageCountdown(event.id, id)))',
    );
  });

  it('a second Cancel clears the line as it is pressed, and one that works ends as the first would', () => {
    expect(stop).toMatch(/const was = missed;\s*setMissed\(null\);/);
    expect(stop).toContain('() => stopped(message, id),');
  });

  it('reads Sending… with It went once the ten seconds are over, and checks Soirely did not stop it after all', () => {
    expect(countdown).toContain('over.current?.();');
    expect(page).toContain("mine?.line === 'went' ? (");
    expect(page).toMatch(/onOver=\{mine == null \? undefined : onOver\}/);
    expect(page).toMatch(/readAsStopped\(found\) && stopped\(message, id\)/);
  });

  it('ends a countdown only once its It went can be said, so a late Cancel’s hold that runs past 0 still reaches it (qa8 #144007)', () => {
    expect(countdown).toContain(
      'if (ended || over.current == null || countdownReads(counting.current) > 0) return;',
    );
  });

  it('holds the second a Cancel was pressed on, for as long as its answer may take (sc-138230)', () => {
    expect(countdown).toContain('holdCountdown(message, shown, CANCEL_ANSWER_MS);');
    expect(countdown.match(/\{shown\}/g)).toHaveLength(1);
    expect(countdown).toContain("t('eventMessages.sendingIn', { count: shown })");
  });

  it('keeps the It went line with the sent message, above Who it reached', () => {
    expect(page.match(/notCancelled=\{wentLine\(/g)).toHaveLength(2);
    const sent = thread.slice(thread.indexOf('export function SentMessage'));
    expect(sent.indexOf('notCancelled')).toBeLessThan(sent.indexOf('<WhoItReached'));
  });

  it('says the line once per change of words and per failed Cancel, not when it moves', () => {
    expect(thread).toContain('if (saidLines.get(id) === key) return undefined;');
    expect(thread).toContain('const key = `${tries} ${words}`;');
  });

  it('forgets what it said once no line is shown or Messages is left, so a later Send now’s failed Cancel is said', () => {
    expect(page).toMatch(
      /useEffect\(\(\) => \{\s*if \(missed == null\) forgetSaidLines\(\);\s*\}, \[missed\]\);/,
    );
    expect(page).toContain('useEffect(() => forgetSaidLines, []);');
  });

  it('reads a message said to have gone again with the list’s next load when its read at 0 did not answer', () => {
    const went = page.slice(
      page.indexOf('const readWent ='),
      page.indexOf('const readWentAgain ='),
    );
    expect(page).toMatch(/const overAfterMissed = [\s\S]*?readWent\(message, id\);/);
    expect(went).toMatch(
      /if \(readAsStopped\(error\)\) stopped\(message, id\);\s*else unread\.current = \{ message, id \};/,
    );
    expect(page).toMatch(
      /if \(missed\?\.id === was\.id && missed\.line === 'went'\) readWent\(was\.message, was\.id\);/,
    );
    expect(page).toMatch(
      /useEffect\(\(\) => \{\s*if \(list\.kind === 'loaded'\) readWentAgain\(\);\s*\}, \[list\]\);/,
    );
  });

  it('drops the line on the next send, Later and Send now', () => {
    expect(page.match(/setMissed\(null\);/g)?.length).toBeGreaterThanOrEqual(5);
    expect(page).toMatch(/const goNow = [^{]*\{\s*setMissed\(null\);/);
  });
});
