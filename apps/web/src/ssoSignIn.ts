import { type SignInOutcome, type SingleSignOnStart, base64Url } from '@soirely/api-client';

import { api } from './api.ts';
import { browser } from './providerSignIn.ts';

const VERIFIER = 'soirely.sso.verifier';

async function attempt(
  email: string,
  forDeletion: boolean,
): Promise<[SingleSignOnStart | null, string]> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));

  const challenge = base64Url(new Uint8Array(hashed));

  return [await api.startSingleSignOn(email, challenge, false, forDeletion), verifier];
}

export function singleSignOnAt(email: string) {
  return api.lookUpSingleSignOn(email);
}

/** A fresh attempt on each press, as one lasts ten minutes; this tab alone keeps what finishes it. */
export async function leaveForSingleSignOn(email: string, forDeletion = false): Promise<boolean> {
  const [start, verifier] = await attempt(email, forDeletion);
  if (start == null) return false;

  sessionStorage.setItem(VERIFIER, verifier);
  browser.leaveFor(start.authorizationUrl);

  return true;
}

/** What finishes the attempt this tab started, once. */
export function takeVerifier(): string | null {
  const verifier = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);

  return verifier;
}

export async function finishSingleSignOn(handle: string): Promise<SignInOutcome> {
  const verifier = takeVerifier();
  if (verifier == null) throw new Error('no single sign-on attempt in this tab');

  return api.signInWithSingleSignOn(handle, verifier);
}
