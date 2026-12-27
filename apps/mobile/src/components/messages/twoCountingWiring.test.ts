import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('two follow-ups counting in one conversation, in the app (lead’s #171960 on sc-134137)', () => {
  it('leaves the other one’s bubble, Cancel and not-cancelled line when one is cancelled', () => {
    expect(page).toMatch(
      /setSent\(\(one\) => \(one\?\.id === id \? null : one\)\);\s*setNewMessages\(\(was\) => was\.filter\(\(one\) => one\.id !== id\)\);\s*setMissed\(\(one\) => \(one\?\.id === id \? null : one\)\);/,
    );
    const stopCountdown = page.slice(
      page.indexOf('const stopCountdown ='),
      page.indexOf('const stopped ='),
    );
    expect(stopCountdown).toContain('setMissed((one) => (one?.id === id ? null : one));');
    expect(page).not.toMatch(/setSent\(null\);\n\s*setMissed\(null\);/);
  });

  it('gives each countdown its own Cancel, the focus after Send on the one just sent', () => {
    expect(page.match(/cancelRef=\{cancelRef\}/g)).toHaveLength(1);
    for (const one of ['pendingNew', 'one', 'pendingFollow', 'shown'])
      expect(page).toContain(`cancelRef={cancelRefOf(${one}.id)}`);
    expect(page).toContain('moveScreenReaderFocus(cancelRefOf(answer.id).current)');
  });
});
