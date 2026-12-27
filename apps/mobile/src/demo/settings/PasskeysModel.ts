import type { TFunction } from 'i18next';

import { dayOf } from './SecuritySample.ts';

export type Unlock = 'faceId' | 'touchId' | 'passkey';

export interface SamplePasskey {
  id: string;
  /** The provider's name when its AAGUID is in the public list; null shows Passkey. */
  provider: string | null;
  /** The backup state (BS) the passkey last reported: Synced, or This device only. */
  synced: boolean;
  added: Date;
}

export interface Factors {
  app: Date | null;
  passkeys: readonly SamplePasskey[];
}

export const PASSKEY_CAP = 10;

export type KeyMode = 'choose' | 'proof' | 'add';

export const APP_ON = new Date(2026, 9, 12);

const PROVIDERS: readonly (string | null)[] = [
  'iCloud Keychain',
  'Google Password Manager',
  null,
  '1Password',
];

export function samplePasskey(index: number): SamplePasskey {
  const provider = PROVIDERS[index % PROVIDERS.length] ?? null;

  return {
    id: `passkey-${index + 1}`,
    provider,
    synced: provider != null,
    added: new Date(2026, 10, 20 - index * 3),
  };
}

export function samplePasskeys(count: number): SamplePasskey[] {
  return Array.from({ length: count }, (_, index) => samplePasskey(index));
}

export function madeHere(ios: boolean, made: Date, count: number): SamplePasskey {
  return {
    id: `made-${count}`,
    provider: ios ? 'iCloud Keychain' : 'Google Password Manager',
    synced: true,
    added: made,
  };
}

export function unlockOf(ios: boolean, enrolled: 'faceId' | 'touchId' | null): Unlock {
  return ios && enrolled != null ? enrolled : 'passkey';
}

const CHOICE: Record<Unlock, { title: string; line: string }> = {
  faceId: { title: 'passkey.faceId', line: 'passkey.faceIdLine' },
  touchId: { title: 'passkey.touchId', line: 'passkey.touchIdLine' },
  passkey: { title: 'passkey.use', line: 'passkey.useLine' },
};

export function passkeyChoice(unlock: Unlock, t: TFunction): { title: string; line: string } {
  const keys = CHOICE[unlock];

  return { title: t(keys.title), line: t(keys.line) };
}

export function appChoice(t: TFunction): { title: string; line: string } {
  return { title: t('passkey.useApp'), line: t('passkey.useAppLine') };
}

export function factorCount(factors: Factors): number {
  return factors.passkeys.length + (factors.app == null ? 0 : 1);
}

export interface FactorRow {
  id: string;
  kind: 'app' | 'passkey';
  title: string;
  line: string;
  /** Every factor but the last has Remove…; the last has Turn off two-factor… in its place. */
  removable: boolean;
}

export function factorRows(factors: Factors, locale: string, t: TFunction): FactorRow[] {
  const removable = factorCount(factors) > 1;
  const rows: (FactorRow & { at: Date })[] = factors.passkeys.map((passkey) => ({
    id: passkey.id,
    kind: 'passkey',
    title: passkey.provider ?? t('passkey.name'),
    line: t(passkey.synced ? 'passkey.syncedAdded' : 'passkey.deviceOnlyAdded', {
      day: dayOf(passkey.added, locale),
    }),
    removable,
    at: passkey.added,
  }));
  if (factors.app != null)
    rows.push({
      id: 'authenticator',
      kind: 'app',
      title: t('passkey.appName'),
      line: t('passkey.appOn', { day: dayOf(factors.app, locale) }),
      removable,
      at: factors.app,
    });

  return rows
    .sort((one, other) => other.at.getTime() - one.at.getTime())
    .map(({ at: _at, ...row }) => row);
}

export function offersAddPasskey(factors: Factors): boolean {
  return factors.passkeys.length < PASSKEY_CAP;
}

export function offersAddApp(factors: Factors): boolean {
  return factors.app == null && factors.passkeys.length > 0;
}

export function secondStep(factors: Factors): 'passkey' | 'code' {
  return factors.passkeys.length > 0 ? 'passkey' : 'code';
}

export function codeInstead(factors: Factors): 'code' | 'recovery' {
  return factors.app == null ? 'recovery' : 'code';
}

export function withoutFactor(factors: Factors, id: string): Factors {
  return id === 'authenticator'
    ? { ...factors, app: null }
    : { ...factors, passkeys: factors.passkeys.filter((passkey) => passkey.id !== id) };
}

export function removeAsk(
  row: FactorRow,
  email: string,
  t: TFunction,
): { title: string; line: string; keep: string; confirm: string; removes: true } {
  if (row.kind === 'app')
    return {
      title: t('passkey.removeAppTitle'),
      line: t('passkey.removeAppLine', { email }),
      keep: t('passkey.keepApp'),
      confirm: t('passkey.removeApp'),
      removes: true,
    };

  return {
    title: t('passkey.removeTitle'),
    line: t('passkey.removeLine', { factor: row.title, line: row.line, email }),
    keep: t('passkey.keepPasskey'),
    confirm: t('passkey.removePasskey'),
    removes: true,
  };
}

export function removedLine(row: FactorRow, email: string, t: TFunction): string {
  return t(row.kind === 'app' ? 'passkey.removedApp' : 'passkey.removed', { email });
}

export function addedLine(kind: 'app' | 'passkey', email: string, t: TFunction): string {
  return t(kind === 'app' ? 'passkey.addedApp' : 'passkey.added', { email });
}

export type PasskeyStep = 'signIn' | 'confirm' | 'reset';

export function waitingWords(
  step: PasskeyStep,
  email: string,
  t: TFunction,
): { title: string; intro: string } {
  switch (step) {
    case 'signIn':
      return { title: t('passkey.waitTitle'), intro: t('passkey.signInLead', { email }) };
    case 'confirm':
      return { title: t('waysCard.proveTitle'), intro: t('passkey.confirmLead') };
    case 'reset':
      return { title: t('waysCard.proveTitle'), intro: t('passkey.resetLead', { email }) };
  }
}

export function changeLead(change: 'remove' | 'addPasskey' | 'addApp', t: TFunction): string {
  switch (change) {
    case 'remove':
      return t('passkey.leadRemove');
    case 'addPasskey':
      return t('passkey.leadAdd');
    case 'addApp':
      return t('passkey.leadAddApp');
  }
}

/** Confirm it's you with passkeys: every proof names the passkey, the changes their own lead (lead, 23 Nov). */
export function passkeyLead(
  proof:
    'link' | 'unlink' | 'everywhere' | 'turnOff' | 'newCodes' | 'remove' | 'addPasskey' | 'addApp',
  email: string,
  t: TFunction,
): string {
  return proof === 'remove' || proof === 'addPasskey' || proof === 'addApp'
    ? changeLead(proof, t)
    : waitingWords('confirm', email, t).intro;
}

/** Use a code instead with passkeys and no app: the code a member has is a recovery code (lead, 23 Nov). */
export function recoveryInstead(t: TFunction): { lead: string; help: string } {
  return { lead: t('passkey.recoveryLead'), help: t('passkey.recoveryHelp') };
}

/** The app's step when two-factor is already on with passkeys (pm, 23 Nov): today's controls, words that are true. */
export function addApp(t: TFunction): { title: string; verb: string; help: string } {
  return {
    title: t('passkey.addApp'),
    verb: t('passkey.addAppVerb'),
    help: t('passkey.addAppHelp'),
  };
}
