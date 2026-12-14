import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isAwaitedReturn } from './providerReturn.ts';

const startSingleSignOn = vi.fn();
const signInWithSingleSignOn = vi.fn();
const openAuthSessionAsync = vi.fn();
const platform = { OS: 'android' };

vi.mock('./api.ts', () => ({ api: { startSingleSignOn, signInWithSingleSignOn } }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync }));
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_algorithm: string, data: Uint8Array<ArrayBuffer>) =>
    crypto.subtle.digest('SHA-256', data),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
}));

const { openSingleSignOnSession, signInThroughSingleSignOn } = await import('./ssoSignIn.ts');
const callback = 'soirely://sign-in/sso?handle=h1';

describe('single sign-on in the system browser (sc-610)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'android';
    startSingleSignOn.mockResolvedValue({ authorizationUrl: 'https://idp.test/authorize' });
  });

  it('asks to come back to the app and spends the handle with its own verifier', async () => {
    openAuthSessionAsync.mockImplementation(async () => {
      expect(isAwaitedReturn(callback)).toBe(true);
      return { type: 'success', url: callback };
    });

    await signInThroughSingleSignOn('ada@ire.events');

    expect(startSingleSignOn).toHaveBeenCalledWith('ada@ire.events', expect.any(String), true);
    const challenge = startSingleSignOn.mock.calls[0]?.[1] as string;
    const verifier = signInWithSingleSignOn.mock.calls[0]?.[1] as string;
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(openAuthSessionAsync).toHaveBeenCalledWith(
      'https://idp.test/authorize',
      'soirely://sign-in/sso',
    );
    expect(signInWithSingleSignOn).toHaveBeenCalledWith('h1', expect.any(String));
    expect(isAwaitedReturn(callback)).toBe(false);
  });

  it.each([
    [{ type: 'success', url: 'soirely://sign-in/sso?error=failed' }, 'ProviderFailed'],
    [{ type: 'cancel' }, 'ProviderCancelled'],
  ])('signs nobody in for %o', async (result, name) => {
    openAuthSessionAsync.mockResolvedValue(result);

    await expect(signInThroughSingleSignOn('ada@ire.events')).rejects.toMatchObject({
      constructor: expect.objectContaining({ name }),
    });
    expect(signInWithSingleSignOn).not.toHaveBeenCalled();
    expect(isAwaitedReturn(callback)).toBe(false);
  });

  it('releases the Android test return when the browser closes without a result', async () => {
    openAuthSessionAsync.mockImplementation(async () => {
      expect(isAwaitedReturn(callback)).toBe(true);
      return { type: 'dismiss' };
    });

    await expect(openSingleSignOnSession('https://idp.test/authorize')).resolves.toEqual({
      type: 'dismiss',
    });
    expect(isAwaitedReturn(callback)).toBe(false);
  });

  it('releases the Android test return when opening the browser fails', async () => {
    const error = new Error('Could not open browser');
    openAuthSessionAsync.mockRejectedValue(error);

    await expect(openSingleSignOnSession('https://idp.test/authorize')).rejects.toBe(error);
    expect(isAwaitedReturn(callback)).toBe(false);
  });

  it('opens the native iOS session without an Android return hold', async () => {
    platform.OS = 'ios';
    openAuthSessionAsync.mockImplementation(async () => {
      expect(isAwaitedReturn(callback)).toBe(false);
      return { type: 'success', url: callback };
    });

    await expect(openSingleSignOnSession('https://idp.test/authorize')).resolves.toEqual({
      type: 'success',
      url: callback,
    });
  });
});
