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
      /if \(!reading\) return undefined;[\s\S]*?screenReaderHolds\(cancel\.current\)/,
    );
  });

  it('hands it to the message only when the Cancel goes with its ten seconds over', () => {
    expect(countdown).toContain(
      'cancelWent(id, holds.current && countdownReads(counting.current) <= 0)',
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

  it('gives every bubble of a message counting down or sent its message', () => {
    expect(page.match(/focusId=\{/g)).toHaveLength(4);
    expect(thread).toContain('focusId={id}');
  });

  it('keeps it on the message as it turns from Sending… to sent, and moves it no more once sent', () => {
    expect(thread).toMatch(/if \(!sending\) focusSettled\(id\);/);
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
