import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('the time under a counting-down bubble shows for the whole countdown (sc-171771)', () => {
  it('keeps the time Soirely gave the send, the one its read gives the message', () => {
    expect(page).toContain(
      'setSent({ id: answer.id, written, sentAt: answer.sentAt, sendsAt: answer.goesAt, follows });',
    );
  });

  it('writes it under New’s bubble before the conversation’s read has it', () => {
    expect(page).toMatch(
      /line=\{\s*pendingNew\.sendsAt == null\s*\? undefined\s*: laterParts\(pendingNew\.sentAt, event\.timeZone\)\.time\s*\}/,
    );
  });

  it('writes it under a follow-up’s bubble before the follow-ups’ read has it', () => {
    expect(page).toMatch(
      /line=\{\s*pendingFollow\.sendsAt == null\s*\? undefined\s*: laterParts\(pendingFollow\.sentAt, event\.timeZone\)\.time\s*\}/,
    );
  });

  it('writes the same time once the read has it', () => {
    expect(page).toContain(
      'laterParts(unconfirmed.get(one.id)?.snapshot.sentAt ?? one.sentAt, event.timeZone)',
    );
    expect(page).toMatch(/<HostMessage\s+id=\{one\.id\}[^>]*\{\.\.\.linesOf\(one\)\}/);
  });
});
