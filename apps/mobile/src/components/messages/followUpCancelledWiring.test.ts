import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return page.slice(start, end);
};
const stopped = between(
  'const stopped = (message: GuestMessageDetails | null, id: string) => {',
  'const overAfterMissed',
);
const followUp = between('} else if (follows != null) {', '} else {');

describe('a Cancel that stops a follow-up shows it was cancelled, as New’s does (sc-161764)', () => {
  it('shows the banner on a phone and the line above the field on a tablet', () => {
    expect(followUp).toMatch(
      /follows: \{ id: follows, people: followPeople \},\s*cancelled: !phone,/,
    );
    expect(followUp).toContain("if (phone) setTold(t('eventMessages.cancelledBack'));");
    expect(page).toMatch(
      /<FollowLine count=\{draft\.follows\?\.people \?\? followPeople\} \/>\s*\{draft\.cancelled === true && draft\.step\.kind === 'write' && \(\s*<StatusLine words=\{t\('eventMessages\.cancelledBack'\)\} \/>/,
    );
  });

  it('shows it only once Soirely has answered the Cancel', () => {
    expect(page).toMatch(
      /cancelAnswered\(gate\.write\(\(\) => api\.stopGuestMessageCountdown\(event\.id, id\)\)\)\s*\.then\(\s*\(\) => stopped\(message, id\),/,
    );
    expect(page).toContain('onCancel={() => stopCountdown(null, pendingFollow)}');
  });

  it('says “Cancelled…” once, after the field: the banner on a phone, aloud on a tablet', () => {
    expect(followUp).toContain('setTimeout(() => focusField(bodyRef.current), SETTLED_MS);');
    expect(followUp.match(/eventMessages\.cancelledBack/g)).toHaveLength(2);
    expect(followUp).toMatch(/if \(phone\) setTold\([^;]+\);\s*else readOut\(/);
  });

  it('shows no cancelled line after a Cancel that does not stop it, or after Send now’s Cancel', () => {
    expect(page).toMatch(
      /if \(after\.stopped\) stopped\(message, id\);\s*else setMissed\(after\.missed\);/,
    );
    const later = between("if (message?.goes === 'later') {", '} else if');
    expect(later).not.toMatch(/setTold|cancelled:/);
    expect(stopped.match(/cancelled: !phone/g)).toHaveLength(2);
  });
});
