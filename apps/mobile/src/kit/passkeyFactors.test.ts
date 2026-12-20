import type { TwoFactorStatus } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  codeStep,
  factorRows,
  heldFactors,
  offersAddApp,
  offersAddPasskey,
  passkeyChoice,
  secondStep,
  turnOnStep,
} from './passkeyFactors.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

function status(factors: TwoFactorStatus['factors'], mostPasskeys = 10): TwoFactorStatus {
  return {
    on: factors.length > 0,
    recoveryCodesLeft: 10,
    passkeysOffered: true,
    mostPasskeys,
    factors,
  };
}

const passkey = (id: string, addedAt: string, provider: string | null = null) =>
  ({ kind: 'passkey', id, provider, synced: provider != null, addedAt }) as const;

describe('the Two-factor authentication card', () => {
  it('lists the factors newest first, a passkey under its provider or Passkey', () => {
    const rows = factorRows(
      [
        { kind: 'app', addedAt: '2026-10-12T10:00:00Z' },
        passkey('p1', '2026-11-20T10:00:00Z', 'iCloud Keychain'),
        passkey('p2', '2026-11-01T10:00:00Z'),
      ],
      'en-GB',
      t,
    );

    expect(rows.map((row) => [row.id, row.title])).toEqual([
      ['p1', 'iCloud Keychain'],
      ['p2', 'passkey.name'],
      ['app', 'passkey.appName'],
    ]);
    expect(rows[0]?.line).toContain('passkey.syncedAdded');
    expect(rows[1]?.line).toContain('passkey.deviceOnlyAdded');
    expect(rows.every((row) => row.removable)).toBe(true);
  });

  it('leaves the last factor without Remove…', () => {
    expect(factorRows([passkey('p1', '2026-11-20T10:00:00Z')], 'en-GB', t)[0]?.removable).toBe(
      false,
    );
  });

  it('offers Add a passkey under the cap, and only where this build offers passkeys', () => {
    const nine = status(
      Array.from({ length: 9 }, (_, i) => passkey(`p${i}`, '2026-11-01T10:00:00Z')),
    );
    const ten = status(
      Array.from({ length: 10 }, (_, i) => passkey(`p${i}`, '2026-11-01T10:00:00Z')),
    );

    expect(offersAddPasskey(nine, true)).toBe(true);
    expect(offersAddPasskey(ten, true)).toBe(false);
    expect(offersAddPasskey(nine, false)).toBe(false);
  });

  it('offers Add an authenticator app with passkeys only', () => {
    expect(offersAddApp(status([passkey('p1', '2026-11-01T10:00:00Z')]))).toBe(true);
    expect(
      offersAddApp(
        status([
          passkey('p1', '2026-11-01T10:00:00Z'),
          { kind: 'app', addedAt: '2026-11-01T10:00:00Z' },
        ]),
      ),
    ).toBe(false);
  });
});

describe('the passkey choice', () => {
  it('is worded for what unlocks the device', () => {
    expect(passkeyChoice('faceId', t).title).toBe('passkey.faceId');
    expect(passkeyChoice('touchId', t).title).toBe('passkey.touchId');
    expect(passkeyChoice('none', t).title).toBe('passkey.use');
  });
});

describe('the step that takes a second factor', () => {
  const appOnly = { app: true, passkeys: false };
  const passkeysOnly = { app: false, passkeys: true };
  const both = { app: true, passkeys: true };

  it('opens the sheet for a member with a passkey, on a build that offers one', () => {
    expect(secondStep(passkeysOnly, true)).toBe('passkey');
    expect(secondStep(both, true)).toBe('passkey');
  });

  it('asks for the code of a member with only the app', () => {
    expect(secondStep(appOnly, true)).toBe('app');
    expect(secondStep(appOnly, false)).toBe('app');
  });

  it('gives what Use a code instead gives on a build with no relying party', () => {
    expect(secondStep(both, false)).toBe('app');
    expect(secondStep(passkeysOnly, false)).toBe('recovery');
  });

  it('has Use a code instead go to Enter a recovery code with passkeys only', () => {
    expect(codeStep(both)).toBe('app');
    expect(codeStep(appOnly)).toBe('app');
    expect(codeStep(passkeysOnly)).toBe('recovery');
  });

  it('reads what the card lists as what the member holds', () => {
    expect(heldFactors(status([passkey('p1', '2026-11-20T10:00:00Z')]))).toEqual(passkeysOnly);
    expect(heldFactors(status([{ kind: 'app', addedAt: '2026-10-12T10:00:00Z' }]))).toEqual(
      appOnly,
    );
  });
});

describe('Turn on two-factor', () => {
  it('asks how only where this build and the API both offer passkeys', () => {
    expect(turnOnStep(status([]), true)).toBe('choose');
    expect(turnOnStep(status([]), false)).toBe('app');
    expect(turnOnStep({ ...status([]), passkeysOffered: false }, true)).toBe('app');
    expect(turnOnStep(null, true)).toBe('app');
  });
});
