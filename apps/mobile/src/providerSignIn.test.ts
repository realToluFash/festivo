import { createHash } from 'node:crypto';

import { ProviderCancelled, ProviderFailed } from '@soirely/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GoogleCredentialResult } from '../modules/google-credential/index.ts';

const platform = vi.hoisted(() => ({ OS: 'android' as 'ios' | 'android' }));
const google = vi.hoisted(() => ({
  clientId: 'soirely-app',
  serverClientId: 'web-1.apps.googleusercontent.com' as string | undefined,
}));
const native = vi.hoisted(() => ({
  googleCredential: undefined as
    | { signIn: (serverClientId: string, nonceHash: string) => Promise<GoogleCredentialResult> }
    | undefined,
}));
const signInWithProvider = vi.fn();
const startProviderAttempt = vi.fn();
const openAuthSessionAsync = vi.fn();

vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('../modules/google-credential/index.ts', () => ({
  get googleCredential() {
    return native.googleCredential;
  },
}));
vi.mock('./config.ts', () => ({
  config: {
    apiBaseUrl: 'http://api.test',
    google: {
      authorizeUrl: 'http://oidc.test/google/authorize',
      tokenUrl: 'http://oidc.test/google/token',
      get clientId() {
        return google.clientId;
      },
      get serverClientId() {
        return google.serverClientId;
      },
      webAuthorizeUrl: 'https://accounts.google.test/auth',
      appLink: 'soirely://oauth/google/app',
    },
    apple: {
      authorizeUrl: 'http://oidc.test/apple/authorize',
      tokenUrl: 'http://oidc.test/apple/token',
      clientId: 'soirely-app',
      servicesId: 'soirely-web',
    },
  },
}));
vi.mock('./api.ts', () => ({ api: { signInWithProvider, startProviderAttempt } }));
vi.mock('./appleSheet.ts', () => ({ appleSheetClosed: () => false }));
const sheet = vi.hoisted(() => ({ isAvailableAsync: vi.fn(), signInAsync: vi.fn() }));
vi.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  ...sheet,
}));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_algorithm: string, data: Uint8Array<ArrayBuffer>) =>
    crypto.subtle.digest('SHA-256', data),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
}));

const {
  signInWithProvider: signIn,
  confirmForDeletion,
  confirmWithProvider,
} = await import('./providerSignIn.ts');
const { isAwaitedReturn } = await import('./providerReturn.ts');

const chooser =
  vi.fn<(serverClientId: string, nonceHash: string) => Promise<GoogleCredentialResult>>();

describe('Google on Android, through its own account chooser (sc-554)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'android';
    google.serverClientId = 'web-1.apps.googleusercontent.com';
    native.googleCredential = { signIn: chooser };
    signInWithProvider.mockResolvedValue({ account: {}, linked: false });
  });

  it('asks for the web client’s token with the nonce’s hash, and sends the raw nonce with it', async () => {
    chooser.mockResolvedValue({ outcome: 'signedIn', idToken: 'google-token' });

    await signIn('google');

    const [serverClientId, nonceHash] = chooser.mock.calls[0] ?? [];
    const [, idToken, nonce] = signInWithProvider.mock.calls[0] ?? [];
    expect(serverClientId).toBe('web-1.apps.googleusercontent.com');
    expect(idToken).toBe('google-token');
    expect(nonce).toEqual(expect.any(String));
    expect(nonce).not.toBe('');
    expect(nonceHash).toBe(
      createHash('sha256')
        .update(nonce as string)
        .digest('hex'),
    );
    expect(openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('asks with a new nonce every time', async () => {
    chooser.mockResolvedValue({ outcome: 'signedIn', idToken: 'google-token' });

    await signIn('google');
    await signIn('google');

    expect(chooser.mock.calls[0]?.[1]).not.toBe(chooser.mock.calls[1]?.[1]);
  });

  it('is a cancellation, with nothing sent, when the chooser is dismissed', async () => {
    chooser.mockResolvedValue({ outcome: 'dismissed' });

    await expect(signIn('google')).rejects.toBeInstanceOf(ProviderCancelled);
    expect(signInWithProvider).not.toHaveBeenCalled();
  });

  it.each(['no Google Play services', 'android.credentials.GetCredentialException.TYPE_UNKNOWN'])(
    'fails, with nothing sent, when the chooser ends in %s',
    async (reason) => {
      chooser.mockResolvedValue({ outcome: 'failed', reason });

      await expect(signIn('google')).rejects.toBeInstanceOf(ProviderFailed);
      expect(signInWithProvider).not.toHaveBeenCalled();
    },
  );

  it('fails on a build made before the chooser was added', async () => {
    native.googleCredential = undefined;

    await expect(signIn('google')).rejects.toBeInstanceOf(ProviderFailed);
  });

  it('keeps the browser and the sandbox when no web client is configured', async () => {
    google.serverClientId = undefined;
    openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });

    await expect(signIn('google')).rejects.toBeInstanceOf(ProviderCancelled);
    expect(chooser).not.toHaveBeenCalled();
    expect(openAuthSessionAsync).toHaveBeenCalledWith(expect.any(String), 'soirely://oauth/google');
  });

  it('links an account through the chooser', async () => {
    chooser.mockResolvedValue({ outcome: 'signedIn', idToken: 'google-token' });

    await expect(confirmWithProvider('google')).resolves.toMatchObject({ idToken: 'google-token' });
    expect(openAuthSessionAsync).not.toHaveBeenCalled();
  });
});

describe("Confirm it's you with Google on Android, answered at the API's return (sc-135116)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'android';
    google.serverClientId = 'web-1.apps.googleusercontent.com';
    native.googleCredential = { signIn: chooser };
    startProviderAttempt.mockResolvedValue({
      redirectUri: 'http://localhost:43080/api/auth/oauth/google/return',
    });
  });

  it("asks the real Google with the web client, to answer the API and come back by the App Link, never the app's scheme", async () => {
    openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });

    await expect(confirmWithProvider('google', true)).rejects.toBeInstanceOf(ProviderCancelled);

    const [asked, returnTo] = openAuthSessionAsync.mock.calls[0] ?? [];
    const url = new URL(String(asked));
    const [provider, state, challenge] = startProviderAttempt.mock.calls[0] ?? [];
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.test/auth');
    expect(url.searchParams.get('client_id')).toBe('web-1.apps.googleusercontent.com');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:43080/api/auth/oauth/google/return',
    );
    expect([
      provider,
      url.searchParams.get('state'),
      url.searchParams.get('code_challenge'),
    ]).toEqual(['google', state, challenge]);
    expect(returnTo).toBe('soirely://oauth/google/app');
    expect(chooser).not.toHaveBeenCalled();
    expect([url.searchParams.get('prompt'), url.searchParams.get('max_age')]).toEqual([
      'login',
      '0',
    ]);
  });

  it("hands over the App Link's handle with the verifier that started it", async () => {
    openAuthSessionAsync.mockResolvedValue({
      type: 'success',
      url: 'soirely://oauth/google/app?handle=abc123',
    });

    const attempt = await confirmWithProvider('google', true);

    const challenge = String(startProviderAttempt.mock.calls[0]?.[2]);
    expect(attempt).toMatchObject({ handle: 'abc123' });
    expect('codeVerifier' in attempt && attempt.codeVerifier).toEqual(expect.any(String));
    expect(
      createHash('sha256')
        .update('codeVerifier' in attempt ? attempt.codeVerifier : '')
        .digest('base64url'),
    ).toBe(challenge);
  });

  it("closes with no notice on Google's Cancel", async () => {
    openAuthSessionAsync.mockResolvedValue({
      type: 'success',
      url: 'soirely://oauth/google/app?error=cancelled',
    });

    await expect(confirmWithProvider('google', true)).rejects.toBeInstanceOf(ProviderCancelled);
  });

  it('fails when the attempt had expired at the API', async () => {
    openAuthSessionAsync.mockResolvedValue({
      type: 'success',
      url: 'soirely://oauth/google/app?error=expired',
    });

    await expect(confirmWithProvider('google', true)).rejects.toBeInstanceOf(ProviderFailed);
  });

  it.each([
    ['comes back', () => ({ type: 'success', url: 'soirely://oauth/google/app?handle=abc123' })],
    [
      'fails',
      () => {
        throw new Error('the Custom Tab failed');
      },
    ],
  ])(
    'holds its App Link from the router while the Custom Tab is open, and lets go once it %s',
    async (_ending, settle) => {
      const awaitedWhileOpen: boolean[] = [];
      openAuthSessionAsync.mockImplementation(async () => {
        awaitedWhileOpen.push(isAwaitedReturn('soirely://oauth/google/app?handle=x'));
        return settle();
      });

      await confirmWithProvider('google', true).catch(() => undefined);

      expect(awaitedWhileOpen).toEqual([true]);
      expect(isAwaitedReturn('soirely://oauth/google/app?handle=x')).toBe(false);
    },
  );

  it('keeps the browser and the sandbox when no web client is configured', async () => {
    google.serverClientId = undefined;
    openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });

    await expect(confirmWithProvider('google', true)).rejects.toBeInstanceOf(ProviderCancelled);
    expect(startProviderAttempt).not.toHaveBeenCalled();
    expect(openAuthSessionAsync).toHaveBeenCalledWith(expect.any(String), 'soirely://oauth/google');
  });
});

describe('Google on iOS', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'ios';
    native.googleCredential = { signIn: chooser };
    openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });
  });

  it('keeps the browser, never the chooser', async () => {
    google.clientId = 'soirely-app';

    await expect(signIn('google')).rejects.toBeInstanceOf(ProviderCancelled);
    expect(chooser).not.toHaveBeenCalled();
    expect(openAuthSessionAsync).toHaveBeenCalledWith(expect.any(String), 'soirely://oauth/google');
  });

  it("comes back on Google's scheme for a real iOS client", async () => {
    google.clientId = '1234-abcd.apps.googleusercontent.com';

    await expect(signIn('google')).rejects.toBeInstanceOf(ProviderCancelled);
    expect(openAuthSessionAsync).toHaveBeenCalledWith(
      expect.stringContaining('client_id=1234-abcd.apps.googleusercontent.com'),
      'com.googleusercontent.apps.1234-abcd:/oauth2redirect/google',
    );
  });
});

describe("the sandbox's return on the app's scheme (sc-169930)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'android';
    google.serverClientId = undefined;
  });

  it.each([
    ['Google sign-in', 'google', () => signIn('google')],
    ['Google reauthentication', 'google', () => confirmWithProvider('google', true)],
    ['Apple linking', 'apple', () => confirmWithProvider('apple')],
    ['Apple reauthentication', 'apple', () => confirmWithProvider('apple', true)],
  ])(
    'holds it from the router while the browser is open for %s',
    async (_step, provider, start) => {
      const returnTo = `soirely://oauth/${provider}`;
      const callback = `${returnTo}?code=c&state=s`;
      const awaitedWhileOpen: boolean[] = [];
      openAuthSessionAsync.mockImplementation(async () => {
        awaitedWhileOpen.push(isAwaitedReturn(callback));
        return { type: 'cancel' };
      });

      await expect(start()).rejects.toBeInstanceOf(ProviderCancelled);

      expect(startProviderAttempt).not.toHaveBeenCalled();
      expect(openAuthSessionAsync).toHaveBeenCalledWith(expect.any(String), returnTo);
      expect(awaitedWhileOpen).toEqual([true]);
      expect(isAwaitedReturn(callback)).toBe(false);
    },
  );
});

describe('Apple, to delete the account (sc-206806)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'ios';
  });

  it('keeps the code the sheet gives, which the API needs to disconnect Soirely', async () => {
    sheet.isAvailableAsync.mockResolvedValue(true);
    sheet.signInAsync.mockResolvedValue({
      identityToken: 'id',
      authorizationCode: 'code-1',
      fullName: null,
    });

    await expect(confirmForDeletion('apple')).resolves.toMatchObject({
      idToken: 'id',
      authorizationCode: 'code-1',
    });
  });

  it("leaves the browser's code for the API to redeem as the web's client", async () => {
    sheet.isAvailableAsync.mockResolvedValue(false);
    openAuthSessionAsync.mockImplementation(async (url: string) => {
      const asked = new URL(url).searchParams;
      expect(asked.get('client_id')).toBe('soirely-web');

      return { type: 'success', url: `soirely://oauth/apple?code=c1&state=${asked.get('state')}` };
    });

    await expect(confirmForDeletion('apple')).resolves.toMatchObject({
      code: 'c1',
      codeVerifier: expect.any(String),
      redirectUri: expect.any(String),
    });
  });
});
