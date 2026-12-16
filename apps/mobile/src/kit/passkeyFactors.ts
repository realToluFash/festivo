import type { TwoFactorFactor, TwoFactorStatus } from '@soirely/api-client';
import { formatDay } from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { Biometry } from '../../modules/passkey/index.ts';

export interface FactorRow {
  /** `app`, or the passkey's id: what the API's remove names. */
  id: string;
  kind: 'app' | 'passkey';
  title: string;
  line: string;
  /** Every factor but the last has Remove…; the last has Turn off two-factor… in its place. */
  removable: boolean;
}

/** The card's factors, newest first (sc-86888). */
export function factorRows(
  factors: readonly TwoFactorFactor[],
  locale: string,
  t: TFunction,
): FactorRow[] {
  const removable = factors.length > 1;

  return [...factors]
    .sort((one, other) => Date.parse(other.addedAt) - Date.parse(one.addedAt))
    .map((factor) => {
      const day = formatDay(factor.addedAt, locale);
      if (factor.kind === 'app')
        return {
          id: 'app',
          kind: 'app',
          title: t('passkey.appName'),
          line: t('passkey.appOn', { day }),
          removable,
        };

      return {
        id: factor.id,
        kind: 'passkey',
        title: factor.provider ?? t('passkey.name'),
        line: factor.synced
          ? t('passkey.syncedAdded', { day })
          : t('passkey.deviceOnlyAdded', { day }),
        removable,
      };
    });
}

export function passkeyCount(status: TwoFactorStatus): number {
  return status.factors.filter((factor) => factor.kind === 'passkey').length;
}

export function holdsApp(status: TwoFactorStatus): boolean {
  return status.factors.some((factor) => factor.kind === 'app');
}

/** Under the cap, and only where this build and the API both offer passkeys. */
export function offersAddPasskey(status: TwoFactorStatus, here: boolean): boolean {
  return here && status.passkeysOffered && passkeyCount(status) < status.mostPasskeys;
}

export function offersAddApp(status: TwoFactorStatus): boolean {
  return !holdsApp(status) && passkeyCount(status) > 0;
}

/** The passkey choice in Turn on two-factor, worded for what unlocks this device. */
export function passkeyChoice(biometry: Biometry, t: TFunction): { title: string; line: string } {
  switch (biometry) {
    case 'faceId':
      return { title: t('passkey.faceId'), line: t('passkey.faceIdLine') };
    case 'touchId':
      return { title: t('passkey.touchId'), line: t('passkey.touchIdLine') };
    case 'none':
      return { title: t('passkey.use'), line: t('passkey.useLine') };
  }
}

export type RemoveAsk = { title: string; line: string; keep: string; confirm: string };

export function removeAsk(row: FactorRow, email: string, t: TFunction): RemoveAsk {
  return row.kind === 'app'
    ? {
        title: t('passkey.removeAppTitle'),
        line: t('passkey.removeAppLine', { email }),
        keep: t('passkey.keepApp'),
        confirm: t('passkey.removeApp'),
      }
    : {
        title: t('passkey.removeTitle'),
        line: t('passkey.removeLine', { factor: row.title, line: row.line, email }),
        keep: t('passkey.keepPasskey'),
        confirm: t('passkey.removePasskey'),
      };
}
