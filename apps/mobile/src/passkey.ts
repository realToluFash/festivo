import type { PasskeyAnswer, PasskeyOptions } from '@soirely/api-client';
import { Platform } from 'react-native';

import { type Biometry, passkeySheet } from '../modules/passkey/index.ts';
import { config } from './config.ts';

/** A build with no relying party, every one against a local stack, offers no passkey anywhere (sc-86888). */
export function passkeysHere(): boolean {
  return config.relyingParty != null && passkeySheet != null;
}

/** What the passkey choice is called on this device: Face ID or Touch ID where one is enrolled. */
export function passkeyKind(): Biometry {
  if (Platform.OS !== 'ios' || passkeySheet == null) return 'none';
  return passkeySheet.biometry();
}

/** `null` when the sheet was cancelled or refused: nothing is sent then. */
export async function askPasskey(options: PasskeyOptions): Promise<PasskeyAnswer | null> {
  return answer(await passkeySheet?.use(JSON.stringify(options)));
}

export async function makePasskey(options: PasskeyOptions): Promise<PasskeyAnswer | null> {
  return answer(await passkeySheet?.make(JSON.stringify(options)));
}

function answer(
  result: Awaited<ReturnType<NonNullable<typeof passkeySheet>['use']>> | undefined,
): PasskeyAnswer | null {
  if (result?.outcome !== 'done') return null;

  try {
    const credential: unknown = JSON.parse(result.credential);
    return credential != null && typeof credential === 'object'
      ? (credential as PasskeyAnswer)
      : null;
  } catch {
    return null;
  }
}
