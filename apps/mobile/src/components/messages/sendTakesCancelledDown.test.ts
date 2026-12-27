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
const check = between('const check = () => {', 'const asked = asks.ask();');
const leave = between('const leaveWriting = () => {', 'const focusDraftBody =');
const write = between('const write = (', 'const refuseSend =');
const takesDown = "setTold((was) => toldAtSend(was, t('eventMessages.cancelledBack')));";

describe('on a phone, Send takes a Cancel’s banner down (sc-170623)', () => {
  it('takes it down at the press, before any refusal, on New and on a follow-up', () => {
    expect(check).toContain(takesDown);
    const at = check.indexOf(takesDown);
    for (const refusal of [
      'refusesAtOnce(stop?.stoppedAt)',
      'firstOver(written)',
      'refusedTo(written.to)',
      "step: { kind: 'checking' }",
    ])
      expect(check.indexOf(refusal)).toBeGreaterThan(at);
    expect(page.match(/onSend=\{check\}/g)).toHaveLength(3);
  });

  it('leaves it up while Send is off on a blank body', () => {
    const guard = check.indexOf("draft.written.message.trim() === ''");

    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(check.indexOf(takesDown));
    expect(check.slice(guard, check.indexOf(takesDown))).toMatch(/\)\s*return;\s*$/);
  });

  it('leaves it up while the host types, and goes with them to the list on Back (sc-186625)', () => {
    expect(write).not.toMatch(/setTold\(|tell\(/);
    expect(leave).not.toMatch(/setTold\(|tell\(/);
    expect(page.match(/setTold\(/g)).toHaveLength(4);
    expect(page).toContain('onClose={() => setTold(null)}');
  });

  it('takes it down without a word or a focus move of its own', () => {
    const start = check.indexOf(takesDown);
    const end = check.indexOf('if (refusesAtOnce(stop?.stoppedAt))', start);

    expect(end).toBeGreaterThan(start);
    expect(check.slice(start, end).trim()).toBe(takesDown);
    expect(check.split(takesDown)).toHaveLength(2);
  });
});
