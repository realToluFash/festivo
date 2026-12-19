import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join(...path), 'utf8');
const page = read('src', 'components', 'SecurityPage.tsx');
const card = read('src', 'components', 'SecurityPasskeys.tsx');
const signIn = read('src', 'steps', 'SignInSecondFactor.tsx');
const reset = read('app', 'reset-password.tsx');

describe('Turn off two-factor… refused by a rule shows where it was pressed (sc-86888)', () => {
  it('puts the refusal on the row Turn off was pressed from', () => {
    expect(page).toMatch(
      /function turnOff\(block: string\): void \{\s+turnOffFrom\.current = block;\s+asking\('turnOff', block, 'turnOff'\);/u,
    );
    expect(page).toMatch(/which === 'turnOff'\s+\? turnOffFrom\.current/u);
  });

  it('presses it from the authenticator row today, and from its own row or the card end once on', () => {
    expect(page).toMatch(/onTurnOff=\{\(\) => turnOff\('authenticator'\)\}/u);
    expect(page).toMatch(/onTurnOff=\{\(block\) => turnOff\(block\)\}/u);
    expect(card).toMatch(/turnOff\(row\.id\)/u);
    expect(card).toMatch(/turnOff\(TURN_OFF_BLOCK\)/u);
  });

  it('shows the refusal at the card end, which is in no row', () => {
    expect(page).toMatch(
      /turnOffError=\{rowError\?\.id === TURN_OFF_BLOCK \? rowError\.message : null\}/u,
    );
    expect(card).toMatch(/turnOffError != null && \(\s+<FieldError message=\{turnOffError\}/u);
  });
});

describe('which step takes the second factor is decided in one place (sc-86888)', () => {
  it('at sign-in', () => {
    expect(signIn).toMatch(/secondStep\(challenge\.factors, passkeysHere\(\)\)/u);
    expect(signIn).toMatch(/setStep\(codeStep\(challenge\.factors\)\)/u);
  });

  it('at the reset code step', () => {
    expect(reset).toMatch(/secondStep\(factors, passkeysHere\(\)\) === 'passkey'/u);
    expect(reset).toMatch(/recoveryOnly=\{codeStep\(factors\) === 'recovery'\}/u);
  });

  it('in Security, for a change and for Turn on two-factor', () => {
    expect(page).toMatch(/secondStep\(factorsHeld, here\) === 'passkey'/u);
    expect(page).toMatch(/if \(isChange\(next\) && passkeyProof\)/u);
    expect(page).toMatch(/passkeyAfter=\{passkeyProof\}/u);
    expect(page).toMatch(/turnOnStep\(twoFactor, here\) === 'choose'/u);
  });

  it('nowhere reads the held factors inline', () => {
    for (const source of [page, signIn, reset])
      expect(source).not.toMatch(/factors\.passkeys &&|passkeys > 0 && here/u);
  });
});
