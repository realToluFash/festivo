import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const TAPS = [
  ['src/steps/useCodeCheck.ts', 'const resend = useCallback(async (): Promise<Resent> => {'],
  ['src/steps/useCodeCheck.ts', 'const textInstead = useCallback(async (): Promise<void> => {'],
  ['src/components/RedeemPhone.tsx', 'async function sendNew(): Promise<void> {'],
  ['src/components/RedeemPhone.tsx', 'async function textInstead(): Promise<void> {'],
  ['app/lost-two-factor.tsx', 'async function resend(): Promise<void> {'],
  ['app/lost-two-factor.tsx', 'async function textInstead(): Promise<void> {'],
] as const;

describe('a code screen tap made with the keys down raises none (sc-149434)', () => {
  it.each(TAPS)('%s lets go of a held field first: %s', (file, start) => {
    const lines = readFileSync(join(...file.split('/')), 'utf8').split('\n');
    const at = lines.findIndex((line) => line.trim() === start);

    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]?.trim()).toBe('keysStayDown();');
  });
});
