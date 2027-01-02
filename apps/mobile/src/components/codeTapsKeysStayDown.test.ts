import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const TAPS = [
  ['src/steps/useCodeCheck.ts', 'const resend = useCallback(async (): Promise<Resent> => {'],
  ['src/steps/useCodeCheck.ts', 'const textInstead = useCallback(async (): Promise<Resent> => {'],
  ['src/components/RedeemPhone.tsx', 'async function sendNew(): Promise<void> {'],
  ['src/components/RedeemPhone.tsx', 'async function textInstead(): Promise<void> {'],
  ['app/lost-two-factor.tsx', 'async function resend(): Promise<void> {'],
  ['app/lost-two-factor.tsx', 'async function textInstead(): Promise<void> {'],
  ['app/verify-email.tsx', 'async function resend(): Promise<void> {'],
  ['src/components/SecurityPassword.tsx', 'async function sendAgain(): Promise<void> {'],
] as const;

describe('a code screen tap made with the keys down raises none (sc-149434)', () => {
  it.each(TAPS)('%s lets go of a held field first: %s', (file, start) => {
    const lines = readFileSync(join(...file.split('/')), 'utf8').split('\n');
    const at = lines.findIndex((line) => line.trim() === start);

    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]?.trim()).toBe('keysStayDown();');
  });
});

describe("Set a password's Send a new code keeps the code until a new one is sent (sc-149434)", () => {
  const file = readFileSync(join('src', 'components', 'SecurityPassword.tsx'), 'utf8');
  const at = file.indexOf('async function sendAgain(): Promise<void> {');
  const body = file.slice(at, file.indexOf('\n  }\n', at));

  it('empties and remounts the field only once the send has answered', () => {
    const answered = body.indexOf('if (!(await sendCode())) return;');

    expect(answered).toBeGreaterThan(-1);
    for (const change of ["code.current = '';", 'setExpired(false);', 'setSent(']) {
      expect(body.indexOf(change)).toBeGreaterThan(answered);
    }
  });

  it('is what the tap runs', () => {
    expect(file).toContain('onPress={() => void sendAgain()}');
  });
});
