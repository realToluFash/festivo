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
    },
    apple: {},
  },
}));
vi.mock('./api.ts', () => ({ api: { signInWithProvider } }));
vi.mock('./appleSheet.ts', () => ({ appleSheetClosed: () => false }));
vi.mock('expo-apple-authentication', () => ({}));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_algorithm: string, data: Uint8Array<ArrayBuffer>) =>
    crypto.subtle.digest('SHA-256', data),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
}));

const { signInWithProvider: signIn, confirmWithProvider } = await import('./providerSignIn.ts');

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

  it('confirms it is you in the browser, asking Google to sign in again, never through the chooser', async () => {
    openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });

    await expect(confirmWithProvider('google', true)).rejects.toBeInstanceOf(ProviderCancelled);

    const url = new URL(String(openAuthSessionAsync.mock.calls[0]?.[0]));
    expect(chooser).not.toHaveBeenCalled();
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('max_age')).toBe('0');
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
