import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = screen.indexOf(from);
  const end = screen.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return screen.slice(start, end);
};

describe('Send opens the check with the keys down; Change it brings them back (sc-199878)', () => {
  const send = between('onSend: () => {', 'onResent:');

  it('puts the keys away before the check or a refusal that keeps the draft opens', () => {
    expect(send).toMatch(/if \(matchesNobody\(draft\)\) \{\s+Keyboard\.dismiss\(\);/u);
    expect(send).toMatch(/Keyboard\.dismiss\(\);\s+const toRefused = /u);
  });

  it('raises no keys on a refused Send: focus moves to the field without them', () => {
    expect(send).not.toContain('focusChecked');
    expect(send).not.toMatch(/\.focus\(\)/u);
  });

  it('returns the keys to the body on Change it, the cursor at the end of the restored body', () => {
    const change = between('onChangeIt: () => {', 'onSend: () => {');
    expect(change).toMatch(
      /const end = draft\?\.body\.length \?\? 0;\s+dispatch\(\{ type: 'changeIt' \}\);/u,
    );
    expect(change).toMatch(/caret\.current = end;/u);
    expect(change).toMatch(
      /setTimeout\(\(\) => \{\s+focusChecked\(bodyRef\);\s+bodyRef\.current\?\.setSelection\(end, end\);\s+\}, 350\);/u,
    );
  });
});
