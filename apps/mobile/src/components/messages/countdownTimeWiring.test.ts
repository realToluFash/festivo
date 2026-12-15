import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const thread = readFileSync(join('src', 'components', 'messages', 'Thread.tsx'), 'utf8');

describe('the time under a counting-down bubble shows for the whole countdown (sc-171771)', () => {
  it('keeps the time Soirely gave the send, the one its read gives the message', () => {
    expect(page).toContain(
      'setSent({ id: answer.id, written, sentAt: answer.sentAt, sendsAt: answer.goesAt, follows });',
    );
  });

  it('writes it under New’s bubble before the conversation’s read has it', () => {
    expect(page).toMatch(
      /countdownTime=\{\s*sent\.sendsAt == null \? undefined : laterParts\(sent\.sentAt, event\.timeZone\)\.time\s*\}/,
    );
  });

  it('writes it under a follow-up’s bubble before the follow-ups’ read has it', () => {
    expect(page).toMatch(
      /countdownTime=\{\s*pendingFollow\.sendsAt == null\s*\? undefined\s*: laterParts\(pendingFollow\.sentAt, event\.timeZone\)\.time\s*\}/,
    );
  });

  it('writes the same time once the read has it', () => {
    expect(page).toContain('? { countdownTime: laterParts(one.sentAt, event.timeZone).time }');
    expect(page).toMatch(/<HostMessage\s+id=\{one\.id\}[^>]*\{\.\.\.linesOf\(one\)\}/);
    expect(page).toMatch(/<HostMessage\s+id=\{shown\.id\}[^>]*\{\.\.\.linesOf\(shown\)\}/);
  });

  it('draws the countdown time without adding it to the screen reader’s traversal', () => {
    expect(thread).toMatch(/<Bubble[^>]*countdownTime=\{countdownTime\}/);
    expect(thread).toContain('const caption = countdownTime ?? line;');
    expect(thread).toMatch(
      /<Text[^>]*aria-hidden=\{countdownTime != null \|\| undefined\}[^>]*>\s*\{caption\}/,
    );
  });
});
