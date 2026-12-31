import {
  type Provider,
  type ProviderSignInAttempt,
  type SignInOutcome,
  type SignedIn,
  ProviderCancelled,
  ProviderFailed,
  appLinkOutcome,
  authorizationUrl,
  base64Url,
  codeFromCallback,
  exchangeCode,
  googleIosRedirectUri,
  hex,
} from '@soirely/api-client';
import {
  AppleAuthenticationScope,
  isAvailableAsync,
  signInAsync as appleSignInAsync,
} from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';
import { Platform } from 'react-native';

import { googleCredential } from '../modules/google-credential/index.ts';
import { api } from './api.ts';
import { appleSheetClosed } from './appleSheet.ts';
import { config } from './config.ts';
import { openReturning } from './openReturning.ts';

export const PROVIDER_NAMES: Record<Provider, string> = { google: 'Google', apple: 'Apple' };

let linkedJustNow: string | null = null;
let linkingOnCode: string | null = null;

function random(): string {
  return base64Url(getRandomBytes(32));
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(
    await digest(CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(value)),
  );
}

function remember(provider: Provider, outcome: SignInOutcome): SignInOutcome {
  const challenged = 'challenge' in outcome;
  linkingOnCode = challenged ? PROVIDER_NAMES[provider] : null;
  linkedJustNow = !challenged && outcome.linked ? PROVIDER_NAMES[provider] : null;

  return outcome;
}

/** What a provider vouched for, before anything is done with it; `name` is Apple's first-time one. */
interface Ran {
  attempt: ProviderSignInAttempt;
  name?: string;
}

/** Google's iOS client comes back only on its own id reversed; the sandbox's on the app's scheme. */
function browserRedirectUri(provider: Provider): string {
  const googleIos =
    provider === 'google' && Platform.OS === 'ios'
      ? googleIosRedirectUri(config.google.clientId)
      : null;

  return googleIos ?? `soirely://oauth/${provider}`;
}

/** The system browser with the code flow and PKCE, the code redeemed here as a native client may. */
async function inBrowser(provider: Provider, reauthenticate = false): Promise<Ran> {
  const redirectUri = browserRedirectUri(provider);
  const state = random();
  const nonce = random();
  const codeVerifier = random();

  const result = await openReturning(
    authorizationUrl(config[provider], {
      redirectUri,
      state,
      nonceHash: hex(await sha256(nonce)),
      codeChallenge: base64Url(await sha256(codeVerifier)),
      ...(provider === 'apple'
        ? { scope: 'openid name email', extra: {} }
        : reauthenticate
          ? { extra: { prompt: 'login', max_age: '0' } }
          : {}),
    }),
    redirectUri,
  );

  if (result.type !== 'success') throw new ProviderCancelled();

  const idToken = await exchangeCode(config[provider], {
    code: codeFromCallback(result.url, state),
    codeVerifier,
    redirectUri,
  });

  return { attempt: { idToken, nonce } };
}

/** Apple's own sheet: the nonce goes in as its hash, and the name comes back on the first time only. */
async function appleSheet(): Promise<Ran & { authorizationCode: string | null }> {
  const nonce = random();

  let credential;
  try {
    credential = await appleSignInAsync({
      requestedScopes: [AppleAuthenticationScope.FULL_NAME, AppleAuthenticationScope.EMAIL],
      nonce: hex(await sha256(nonce)),
    });
  } catch (error) {
    if (appleSheetClosed(error)) throw new ProviderCancelled();
    throw new ProviderFailed('the Apple sheet failed');
  }

  if (credential.identityToken == null) throw new ProviderFailed('no identity token');

  const name = [credential.fullName?.givenName, credential.fullName?.familyName]
    .filter((part): part is string => part != null && part.trim() !== '')
    .join(' ');

  return {
    attempt: { idToken: credential.identityToken, nonce },
    name,
    authorizationCode: credential.authorizationCode,
  };
}

/** Android in Custom Tabs: the provider answers the API's own return, and a one-time handle comes back by App Link. */
async function throughTheApi(
  provider: Provider,
  appLink: string,
  client: { authorizeUrl: string; clientId: string },
  ask: { scope?: string; extra: Record<string, string> },
): Promise<Ran> {
  const state = random();
  const nonce = random();
  const codeVerifier = random();
  const codeChallenge = base64Url(await sha256(codeVerifier));

  const { redirectUri } = await api.startProviderAttempt(provider, state, codeChallenge);

  const url = authorizationUrl(client, {
    redirectUri,
    state,
    nonceHash: hex(await sha256(nonce)),
    codeChallenge,
    ...ask,
  });

  const result = await openReturning(url, appLink);

  if (result.type !== 'success') throw new ProviderCancelled();

  const outcome = appLinkOutcome(result.url);
  if (outcome == null) throw new ProviderFailed('the App Link carried no handle');
  if ('cancelled' in outcome) throw new ProviderCancelled();

  return { attempt: { handle: outcome.handle, codeVerifier, nonce } };
}

/** Google's own account chooser over the app (Credential Manager), the token bound to a nonce every time. */
async function googleChooser(serverClientId: string): Promise<Ran> {
  if (googleCredential == null) throw new ProviderFailed('a build without the Google chooser');

  const nonce = random();
  const result = await googleCredential.signIn(serverClientId, hex(await sha256(nonce)));

  if (result.outcome === 'dismissed') throw new ProviderCancelled();
  if (result.outcome === 'failed') throw new ProviderFailed(result.reason);

  return { attempt: { idToken: result.idToken, nonce } };
}

/** On iOS Apple is the system sheet, as App Store review expects; on Android Google is its chooser; elsewhere both run in the browser. */
async function run(provider: Provider, reauthenticate = false): Promise<Ran> {
  if (
    provider === 'google' &&
    Platform.OS === 'android' &&
    !reauthenticate &&
    config.google.serverClientId != null
  ) {
    return googleChooser(config.google.serverClientId);
  }

  if (provider === 'apple' && Platform.OS === 'ios' && (await isAvailableAsync())) {
    return appleSheet();
  }

  if (provider === 'apple' && Platform.OS === 'android' && config.apple.appLink != null) {
    return throughTheApi(
      'apple',
      config.apple.appLink,
      { authorizeUrl: config.apple.authorizeUrl, clientId: config.apple.servicesId },
      { scope: 'openid name email', extra: { response_mode: 'form_post' } },
    );
  }

  // Credential Manager cannot ask Google to sign in again, and Google refuses the app's scheme (sc-135116).
  if (
    provider === 'google' &&
    Platform.OS === 'android' &&
    reauthenticate &&
    config.google.serverClientId != null
  ) {
    return throughTheApi(
      'google',
      config.google.appLink,
      { authorizeUrl: config.google.webAuthorizeUrl, clientId: config.google.serverClientId },
      { extra: { prompt: 'login', max_age: '0' } },
    );
  }

  return inBrowser(provider, reauthenticate);
}

export async function signInWithProvider(provider: Provider): Promise<SignInOutcome> {
  const { attempt, name } = await run(provider);

  const outcome =
    'handle' in attempt
      ? await api.exchangeAppleHandle(attempt)
      : 'idToken' in attempt
        ? await api.signInWithProvider(provider, attempt.idToken, attempt.nonce, name)
        : null;
  if (outcome == null) throw new ProviderFailed('a code the app cannot redeem');

  return remember(provider, outcome);
}

/** Security's own run, never a sign-in: `reauthenticate` when confirming it is you, so Google asks again. */
export async function confirmWithProvider(
  provider: Provider,
  reauthenticate = false,
): Promise<ProviderSignInAttempt> {
  return (await run(provider, reauthenticate)).attempt;
}

/** For deleting the account: Apple's answer keeps the code the API needs to disconnect Soirely (sc-206806). */
export async function confirmForDeletion(provider: Provider): Promise<ProviderSignInAttempt> {
  if (provider !== 'apple') return confirmWithProvider(provider, true);
  if (Platform.OS === 'ios' && (await isAvailableAsync())) {
    const { attempt, authorizationCode } = await appleSheet();

    return authorizationCode == null ? attempt : { ...attempt, authorizationCode };
  }
  if (Platform.OS === 'android' && config.apple.appLink != null)
    return confirmWithProvider('apple');

  return appleCode();
}

/** The code left for the API to redeem, which it does as the web's client. */
async function appleCode(): Promise<ProviderSignInAttempt> {
  const redirectUri = browserRedirectUri('apple');
  const state = random();
  const nonce = random();
  const codeVerifier = random();
  const result = await openReturning(
    authorizationUrl(
      { ...config.apple, clientId: config.apple.servicesId },
      {
        redirectUri,
        state,
        nonceHash: hex(await sha256(nonce)),
        codeChallenge: base64Url(await sha256(codeVerifier)),
        scope: 'openid name email',
        extra: {},
      },
    ),
    redirectUri,
  );
  if (result.type !== 'success') throw new ProviderCancelled();

  return { code: codeFromCallback(result.url, state), codeVerifier, redirectUri, nonce };
}

/** The code passed: a provider sign-in it finished may have linked its provider only now. */
export function codePassed(signedIn: SignedIn): SignedIn {
  if (signedIn.linked && linkingOnCode != null) linkedJustNow = linkingOnCode;
  linkingOnCode = null;

  return signedIn;
}

/** "Google is now linked": the provider to name, once, on the screen the person lands on. */
export function takeLinkedNotice(): string | null {
  const linked = linkedJustNow;
  linkedJustNow = null;

  return linked;
}
