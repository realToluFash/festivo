import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = conversation.indexOf(from);

  return conversation.slice(start, conversation.indexOf(to, start));
};

describe("a new message's check has no day line, as in the product (sc-203546)", () => {
  it('draws Today only once a message has gone or is counting down', () => {
    const draft = between('function draftParts(', 'function manyMark(');
    expect(draft).toContain('const sentBefore = (m.thread?.earlier.length ?? 0) > 0;');
    expect(draft).toMatch(
      /own\.bare === true \|\| \(own\.writing && !sentBefore\) \? \(\s*own\.stream\s*\) : \(\s*<>\s*<DayRule text=\{W\.today\} \/>/u,
    );
  });

  it('counts the check as still writing', () => {
    const check = between("if (draft.step === 'check')", '  return {\n    line:');
    expect(check).toContain('writing: true,');
  });
});
