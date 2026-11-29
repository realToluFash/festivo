import { beforeEach, describe, expect, it, vi } from 'vitest';

const startSingleSignOn = vi.fn();
const signInWithSingleSignOn = vi.fn();
const openAuthSessionAsync = vi.fn();

vi.mock('./api.ts', () => ({ api: { startSingleSignOn, signInWithSingleSignOn } }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async () => new ArrayBuffer(32),
  getRandomBytes: (size: number) => new Uint8Array(size),
}));

const { signInThroughSingleSignOn } = await import('./ssoSignIn.ts');

describe('single sign-on in the system browser (sc-610)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    startSingleSignOn.mockResolvedValue({ authorizationUrl: 'https://idp.test/authorize' });
  });

  it('asks to come back to the app and spends the handle with its own verifier', async () => {
    openAuthSessionAsync.mockResolvedValue({
      type: 'success',
      url: 'soirely://sign-in/sso?handle=h1',
    });

    await signInThroughSingleSignOn('ada@ire.events');

    expect(startSingleSignOn).toHaveBeenCalledWith('ada@ire.events', expect.any(String), true);
    expect(openAuthSessionAsync).toHaveBeenCalledWith(
      'https://idp.test/authorize',
      'soirely://sign-in/sso',
    );
    expect(signInWithSingleSignOn).toHaveBeenCalledWith('h1', expect.any(String));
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
  });
});
