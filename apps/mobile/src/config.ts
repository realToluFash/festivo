import Constants from 'expo-constants';

/**
 * Where the API is, from configuration rather than from a literal.
 *
 * Bundled at build time via app.config.ts, which is right for mobile and wrong
 * for the web client — see the note in app.config.ts for why the two differ.
 *
 * The development fallback is localhost, and it is deliberately NOT a remote
 * host. A simulator reaches the host machine on localhost; a real device does
 * not, and the README says what to set instead. Falling back to a staging URL
 * would mean a device that appears to work while quietly writing to the wrong
 * environment.
 */
interface Extra {
  apiUrl?: string;
  webUrl?: string;
  environment?: string;
  mercureUrl?: string;
  privacyEmail?: string;
  googleAuthorizeUrl?: string;
  googleTokenUrl?: string;
  googleIosClientId?: string;
  googleWebClientId?: string;
  googleAppLink?: string;
  appleAuthorizeUrl?: string;
  appleTokenUrl?: string;
  appleClientId?: string;
  appleServicesId?: string;
  appleAppLink?: string;
  appStoreId?: string;
  relyingParty?: string;
  eas?: { projectId?: string };
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

const DEVELOPMENT_FALLBACK = 'http://localhost:8080';
/** Compose's web client, reached from a simulator as the API is. */
const DEVELOPMENT_WEB = 'http://localhost:5173';
/** Compose's Mercure hub, reached from a simulator as the API is. */
const DEVELOPMENT_MERCURE = 'http://localhost:3000/.well-known/mercure';
/** The local sign-in sandbox (compose service `oidc`), reached from a simulator as the API is. */
const SANDBOX = 'http://localhost:8089';
/** Google's own sign-in page: where the web client lives, which the account chooser already asks on every build. */
const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';

export const config = {
  apiBaseUrl: (extra.apiUrl ?? DEVELOPMENT_FALLBACK).replace(/\/$/, ''),
  environment: extra.environment ?? 'development',
  /** Where the web's pages are, such as /terms (sc-150522). */
  webBaseUrl: (extra.webUrl === undefined || extra.webUrl === ''
    ? DEVELOPMENT_WEB
    : extra.webUrl
  ).replace(/\/$/, ''),
  privacyAddress:
    extra.privacyEmail == null || extra.privacyEmail === ''
      ? 'support@soirely.com'
      : extra.privacyEmail,
  /** Where the bell's live updates come from (sc-3980). */
  mercureUrl: extra.mercureUrl ?? DEVELOPMENT_MERCURE,
  /** True when nothing configured the URL, so a screen can say so out loud. */
  usingFallbackApiUrl: extra.apiUrl == null || extra.apiUrl === '',
  google: {
    authorizeUrl: extra.googleAuthorizeUrl ?? `${SANDBOX}/google/authorize`,
    tokenUrl: extra.googleTokenUrl ?? `${SANDBOX}/google/token`,
    clientId: extra.googleIosClientId ?? 'soirely-app',
    /** Android only: the web client, the audience Credential Manager's token carries; unset, Android keeps the browser and the sandbox. */
    serverClientId: extra.googleWebClientId === '' ? undefined : extra.googleWebClientId,
    /** Android's Confirm it's you asks the real Google with the web client, never the sandbox. */
    webAuthorizeUrl: GOOGLE_AUTHORIZE,
    /** Where the API sends Google's answer on to the app: the verified https App Link, or the scheme on a test build. */
    appLink:
      extra.googleAppLink == null || extra.googleAppLink === ''
        ? 'soirely://oauth/google/app'
        : extra.googleAppLink,
  },
  /** Off iOS, where the native sheet is used, Apple runs in the browser like Google. */
  apple: {
    authorizeUrl: extra.appleAuthorizeUrl ?? `${SANDBOX}/apple/authorize`,
    tokenUrl: extra.appleTokenUrl ?? `${SANDBOX}/apple/token`,
    clientId: extra.appleClientId ?? 'soirely-app',
    /** Android only: the web's Services ID, which the API redeems Apple's form_post code with. */
    servicesId: extra.appleServicesId ?? 'soirely-web',
    /** The verified https App Link Apple's form_post comes back by; unset, Android keeps the sandbox path. */
    appLink: extra.appleAppLink === '' ? undefined : extra.appleAppLink,
  },
  /** Soirely's numeric App Store id, for Update (sc-22620); unset until the app is listed, iOS searches the App Store. */
  appStoreId: extra.appStoreId === '' ? undefined : extra.appStoreId,
  /** The passkeys' relying party; unset, this build offers no passkey anywhere (sc-86888). */
  relyingParty: extra.relyingParty === '' ? undefined : extra.relyingParty,
  easProjectId: extra.eas?.projectId === '' ? undefined : extra.eas?.projectId,
} as const;
