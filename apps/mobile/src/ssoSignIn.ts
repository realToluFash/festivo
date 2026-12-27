import {
  type SignInOutcome,
  type SingleSignOnPage,
  type SingleSignOnStart,
  ProviderCancelled,
  ProviderFailed,
  base64Url,
} from '@soirely/api-client';
import { answeredWithin, NotReached } from '@soirely/domain';
import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { Platform } from 'react-native';

import { api } from './api.ts';
import { openReturning } from './openReturning.ts';

const RETURN = 'soirely://sign-in/sso';

export function openSingleSignOnSession(authorizationUrl: string) {
  return Platform.OS === 'android'
    ? openReturning(authorizationUrl, RETURN)
    : openAuthSessionAsync(authorizationUrl, RETURN);
}

export async function runSingleSignOnTest(
  organisationId: string,
  readResult: (result: Promise<SingleSignOnPage>) => Promise<void>,
): Promise<void> {
  const { authorizationUrl } = await api.testSingleSignOn(organisationId, true);
  const result = await openSingleSignOnSession(authorizationUrl);
  if (result.type !== 'success') return;

  await readResult(
    answeredWithin(
      (signal) => api.singleSignOn(organisationId, { signal }),
      () => new NotReached(),
    ),
  );
}

async function attempt(
  email: string,
  forDeletion = false,
): Promise<[SingleSignOnStart | null, string]> {
  const verifier = base64Url(getRandomBytes(32));
  const hashed = await digest(CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier));

  return [
    await api.startSingleSignOn(email, base64Url(new Uint8Array(hashed)), true, forDeletion),
    verifier,
  ];
}

export function singleSignOnAt(email: string) {
  return api.lookUpSingleSignOn(email);
}

/** The provider in the system browser (RFC 8252, sc-610), and the one-time handle it comes back with, spent with this attempt's verifier. */
export async function signInThroughSingleSignOn(email: string): Promise<SignInOutcome> {
  const { handle, codeVerifier } = await singleSignOnHandle(email);

  return api.signInWithSingleSignOn(handle, codeVerifier);
}

/** `forDeletion` brings back a handle that only proves who it is, and signs nobody in (sc-206806). */
export async function singleSignOnHandle(
  email: string,
  forDeletion = false,
): Promise<{ handle: string; codeVerifier: string }> {
  const [start, codeVerifier] = await attempt(email, forDeletion);
  if (start == null) throw new ProviderFailed('no single sign-on at this address');

  const result = await openSingleSignOnSession(start.authorizationUrl);
  if (result.type !== 'success') throw new ProviderCancelled();

  const handle = /[?&]handle=([^&#]+)/u.exec(result.url)?.[1];
  if (handle == null) throw new ProviderFailed('the sign-in did not come back');

  return { handle: decodeURIComponent(handle), codeVerifier };
}
