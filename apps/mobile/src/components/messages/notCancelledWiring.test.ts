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
    expect(stop).toContain('const after = afterRefusal(was, id, error);');
    expect(stop).toMatch(
      /if \(after\.stopped\) stopped\(message, id\);\s*else setMissed\(after\.missed\);/,
    );
    expect(page).toMatch(
      /<CountdownLine[\s\S]*?onCancel=\{onCancel\}[\s\S]*?\/>\s*\)\}\s*\{mine != null && <NotCancelledLine/,
    );
  });

  it('puts every countdown on the screen through the one with the line', () => {
    expect(page.match(/<CountingOn\b/g)).toHaveLength(4);
    expect(page.match(/<CountdownLine\b/g)).toHaveLength(1);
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
    expect(page).toMatch(/readAsStopped\(error\) && stopped\(message, id\)/);
  });

  it('keeps the It went line with the sent message, above Who it reached', () => {
    expect(page.match(/notCancelled=\{wentLine\(/g)).toHaveLength(2);
    const sent = thread.slice(thread.indexOf('export function SentMessage'));
    expect(sent.indexOf('notCancelled')).toBeLessThan(
      sent.indexOf("t('eventMessages.whoItReached')"),
    );
  });

  it('says the line once per change of words and per failed Cancel, not when it moves', () => {
    expect(thread).toContain('if (saidLines.get(id) === key) return undefined;');
    expect(thread).toContain('const key = `${tries} ${words}`;');
  });

  it('drops the line on the next send, Later and Send now', () => {
    expect(page.match(/setMissed\(null\);/g)?.length).toBeGreaterThanOrEqual(5);
    expect(page).toMatch(/const goNow = [^{]*\{\s*setMissed\(null\);/);
  });
});
