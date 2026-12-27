import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

import {
  APP_ON,
  codeInstead,
  factorRows,
  type Factors,
  offersAddApp,
  offersAddPasskey,
  PASSKEY_CAP,
  passkeyChoice,
  passkeyLead,
  samplePasskeys,
  secondStep,
  unlockOf,
  withoutFactor,
} from './PasskeysModel.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const appOnly: Factors = { app: APP_ON, passkeys: [] };
const passkeysOnly: Factors = { app: null, passkeys: samplePasskeys(2) };
const both: Factors = { app: APP_ON, passkeys: samplePasskeys(2) };

describe('the passkey choice', () => {
  it('names Face ID or Touch ID where one is enrolled on an iPhone or iPad', () => {
    expect(passkeyChoice(unlockOf(true, 'faceId'), t).title).toBe('Use Face ID');
    expect(passkeyChoice(unlockOf(true, 'touchId'), t).title).toBe('Use Touch ID');
  });

  it('says Use a passkey on Android, and on an iPhone with neither enrolled', () => {
    expect(passkeyChoice(unlockOf(false, 'faceId'), t).title).toBe('Use a passkey');
    expect(passkeyChoice(unlockOf(true, null), t).title).toBe('Use a passkey');
  });
});

describe('the Two-factor card', () => {
  it('lists the factors newest first, each passkey with its provider, backup state and day', () => {
    const rows = factorRows(both, 'en-US', t);

    expect(rows.map((row) => row.title)).toEqual([
      'iCloud Keychain',
      'Google Password Manager',
      'Authenticator app',
    ]);
    expect(rows[0]?.line).toBe('Synced · Added Nov 20');
    expect(rows[2]?.line).toBe('Turned on Oct 12');
  });

  it('shows Passkey and This device only for a passkey with no known provider', () => {
    const row = factorRows({ app: null, passkeys: samplePasskeys(3) }, 'en-US', t)[2];

    expect(row?.title).toBe('Passkey');
    expect(row?.line).toBe('This device only · Added Nov 14');
  });

  it('offers Remove… on every factor but the last', () => {
    expect(factorRows(both, 'en-US', t).every((row) => row.removable)).toBe(true);
    expect(factorRows(appOnly, 'en-US', t)[0]?.removable).toBe(false);
    expect(factorRows(withoutFactor(passkeysOnly, 'passkey-1'), 'en-US', t)[0]?.removable).toBe(
      false,
    );
  });

  it('offers Add a passkey under 10, and Add an authenticator app with passkeys only', () => {
    expect(offersAddPasskey({ app: null, passkeys: samplePasskeys(PASSKEY_CAP - 1) })).toBe(true);
    expect(offersAddPasskey({ app: null, passkeys: samplePasskeys(PASSKEY_CAP) })).toBe(false);
    expect(offersAddApp(passkeysOnly)).toBe(true);
    expect(offersAddApp(both)).toBe(false);
    expect(offersAddApp(appOnly)).toBe(false);
  });
});

describe('after the first factor', () => {
  it('takes a passkey from a member with one, and a code from a member with only the app', () => {
    expect(secondStep(both)).toBe('passkey');
    expect(secondStep(appOnly)).toBe('code');
  });

  it('sends Use a code instead to Enter a recovery code with passkeys only', () => {
    expect(codeInstead(both)).toBe('code');
    expect(codeInstead(passkeysOnly)).toBe('recovery');
  });
});

describe('Confirm it’s you with a passkey', () => {
  it('names the passkey for Turn off and Make new codes, never an app the member may not have', () => {
    for (const proof of ['turnOff', 'newCodes', 'everywhere'] as const)
      expect(passkeyLead(proof, 'sam@example.com', t)).toBe(
        'Use your passkey to confirm this change.',
      );
  });

  it('keeps each change its own lead', () => {
    expect(passkeyLead('remove', 'sam@example.com', t)).toBe(
      'Confirm it’s you before you remove it.',
    );
    expect(passkeyLead('addApp', 'sam@example.com', t)).toBe(
      'Confirm it’s you before you add an authenticator app.',
    );
  });
});
