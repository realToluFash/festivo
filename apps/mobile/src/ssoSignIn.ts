import {
  type SignInOutcome,
  type SingleSignOnStart,
  ProviderCancelled,
  ProviderFailed,
  base64Url,
} from '@soirely/api-client';
import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';

import { api } from './api.ts';

const RETURN = 'soirely://sign-in/sso';

async function attempt(email: string): Promise<[SingleSignOnStart | null, string]> {
  const verifier = base64Url(getRandomBytes(32));
  const hashed = await digest(CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier));

  return [await api.startSingleSignOn(email, base64Url(new Uint8Array(hashed)), true), verifier];
}

export async function singleSignOnAt(email: string): Promise<SingleSignOnStart | null> {
  return (await attempt(email))[0];
}

/** The provider in the system browser (RFC 8252, sc-610), and the one-time handle it comes back with, spent with this attempt's verifier. */
export async function signInThroughSingleSignOn(email: string): Promise<SignInOutcome> {
  const [start, verifier] = await attempt(email);
  if (start == null) throw new ProviderFailed('no single sign-on at this address');

  const result = await openAuthSessionAsync(start.authorizationUrl, RETURN);
  if (result.type !== 'success') throw new ProviderCancelled();

  const handle = /[?&]handle=([^&#]+)/u.exec(result.url)?.[1];
  if (handle == null) throw new ProviderFailed('the sign-in did not come back');

  return api.signInWithSingleSignOn(decodeURIComponent(handle), verifier);
}
