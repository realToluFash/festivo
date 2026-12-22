import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  return start < 0 ? '' : text.slice(start, text.indexOf(to, start));
};
const send = between(screen, 'onSend: () => {', 'onResent:');
const changeIt = between(screen, 'onChangeIt: () => {', 'onSend: () => {');

describe('the send check opens with the keys down and Change it raises them in the body (sc-199878)', () => {
  it('puts the keys away on a Send that opens the check or is refused with the draft kept', () => {
    const past = send.slice(send.indexOf('if (matchesNobody(draft))'));
    expect(past).toMatch(/if \(matchesNobody\(draft\)\) \{\s+Keyboard\.dismiss\(\);/u);
    expect(past).toMatch(
      /if \(canSend\(draft\) && field == null\) Keyboard\.dismiss\(\);\s+const toRefused = toRefusalOf/u,
    );
  });

  it('waits for native dismissal on Android follow-ups', () => {
    expect(send).toMatch(/putKeysDownThen\([\s\S]*?dispatch\(\{ type: 'send' \}\)/u);
  });

  it('leaves the keys down on a refusal that names a field too long', () => {
    const over = between(send, 'if (over[0] != null) {', '\n      }\n');
    expect(over).toContain('moveScreenReaderFocus(field.current)');
    expect(over).not.toMatch(/focusChecked|\.focus\(\)/u);
  });

  it('puts the cursor at the end of the restored message body on Change it', () => {
    expect(changeIt).toMatch(
      /dispatch\(\{ type: 'changeIt' \}\);[\s\S]*focusChecked\(bodyRef\);\s+bodyRef\.current\?\.setSelection\(end, end\);/u,
    );
  });

  it('lands an Insert after Change it at the end of the restored body', () => {
    expect(changeIt).toMatch(
      /const end = draft\?\.body\.length \?\? 0;[\s\S]*dispatch\(\{ type: 'changeIt' \}\);\s+caret\.current = end;/u,
    );
  });
});
