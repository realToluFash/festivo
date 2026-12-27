import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isAwaitedReturn } from './providerReturn.ts';

const startSingleSignOn = vi.fn();
const signInWithSingleSignOn = vi.fn();
const testSingleSignOn = vi.fn();
const singleSignOn = vi.fn();
const openAuthSessionAsync = vi.fn();
const platform = { OS: 'android' };

vi.mock('./api.ts', () => ({
  api: { startSingleSignOn, signInWithSingleSignOn, testSingleSignOn, singleSignOn },
}));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync }));
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_algorithm: string, data: Uint8Array<ArrayBuffer>) =>
    crypto.subtle.digest('SHA-256', data),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
}));

const {
  openSingleSignOnSession,
  runSingleSignOnTest,
  signInThroughSingleSignOn,
  singleSignOnHandle,
} = await import('./ssoSignIn.ts');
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

    expect(startSingleSignOn).toHaveBeenCalledWith(
      'ada@ire.events',
      expect.any(String),
      true,
      false,
    );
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

  it('brings back a handle to delete the account with, and signs nobody in (sc-206806)', async () => {
    openAuthSessionAsync.mockResolvedValue({ type: 'success', url: callback });

    const { handle, codeVerifier } = await singleSignOnHandle('ada@ire.events', true);

    expect(startSingleSignOn).toHaveBeenCalledWith(
      'ada@ire.events',
      createHash('sha256').update(codeVerifier).digest('base64url'),
      true,
      true,
    );
    expect(handle).toBe('h1');
    expect(signInWithSingleSignOn).not.toHaveBeenCalled();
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

describe('reading the result of a single sign-on test (sc-177136)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testSingleSignOn.mockResolvedValue({ authorizationUrl: 'https://idp.test/authorize' });
  });

  it.each([
    ['android', 'dismiss'],
    ['ios', 'cancel'],
  ])('leaves the current result in place when the browser is closed on %s', async (os, type) => {
    platform.OS = os;
    openAuthSessionAsync.mockResolvedValue({ type });
    const readResult = vi.fn();

    await runSingleSignOnTest('org', readResult);

    expect(testSingleSignOn).toHaveBeenCalledWith('org', true);
    expect(singleSignOn).not.toHaveBeenCalled();
    expect(readResult).not.toHaveBeenCalled();
  });

  it.each(['android', 'ios'])(
    'reads the recorded result after the browser returns on %s',
    async (os) => {
      platform.OS = os;
      openAuthSessionAsync.mockResolvedValue({ type: 'success', url: 'soirely://sign-in/sso' });
      const page = { test: 'failed' };
      singleSignOn.mockResolvedValue(page);
      const readResult = vi.fn(async (result: Promise<unknown>) => {
        expect(await result).toBe(page);
      });

      await runSingleSignOnTest('org', readResult);

      expect(readResult).toHaveBeenCalledTimes(1);
      expect(singleSignOn).toHaveBeenCalledWith('org', { signal: expect.any(AbortSignal) });
    },
  );

  it('rejects the read and aborts the GET at 20 seconds', async () => {
    vi.useFakeTimers();
    try {
      openAuthSessionAsync.mockResolvedValue({ type: 'success', url: 'soirely://sign-in/sso' });
      singleSignOn.mockImplementation(() => new Promise(() => {}));
      const readResult = vi.fn(async (result: Promise<unknown>) => {
        await expect(result).rejects.toMatchObject({ name: 'NotReached' });
      });

      const test = runSingleSignOnTest('org', readResult);
      await vi.advanceTimersByTimeAsync(19_999);
      const signal = singleSignOn.mock.calls[0]?.[1].signal as AbortSignal;
      expect(signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      await test;
      expect(signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
