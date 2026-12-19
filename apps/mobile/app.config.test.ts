import { afterEach, describe, expect, it, vi } from 'vitest';

async function androidConfig() {
  vi.resetModules();
  const { default: config } = await import('./app.config.ts');
  return config.android ?? {};
}

describe('the Android Firebase file', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is the path EAS gives in GOOGLE_SERVICES_JSON', async () => {
    vi.stubEnv('GOOGLE_SERVICES_JSON', '/eas/secrets/google-services.json');

    expect((await androidConfig()).googleServicesFile).toBe('/eas/secrets/google-services.json');
  });

  it('is not named at all without GOOGLE_SERVICES_JSON', async () => {
    vi.stubEnv('GOOGLE_SERVICES_JSON', undefined);

    expect(await androidConfig()).not.toHaveProperty('googleServicesFile');
  });
});

describe("the passkeys' relying party (sc-86888)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function iosConfig() {
    vi.resetModules();
    const { default: config } = await import('./app.config.ts');
    return config;
  }

  it('lets the iOS app use its passkeys through webcredentials', async () => {
    vi.stubEnv('EXPO_PUBLIC_WEB_URL', 'https://qa.soirely.com');
    vi.stubEnv('EXPO_PUBLIC_RELYING_PARTY', 'qa.soirely.com');

    const config = await iosConfig();

    expect(config.ios?.associatedDomains).toEqual([
      'applinks:qa.soirely.com',
      'webcredentials:qa.soirely.com',
    ]);
    expect(config.extra?.relyingParty).toBe('qa.soirely.com');
  });

  it('is absent on a local stack, whose localhost no associated domain can name', async () => {
    vi.stubEnv('EXPO_PUBLIC_WEB_URL', undefined);
    vi.stubEnv('EXPO_PUBLIC_RELYING_PARTY', 'localhost');

    const config = await iosConfig();

    expect(config.ios).not.toHaveProperty('associatedDomains');
    expect(config.extra?.relyingParty).toBeUndefined();
  });
});
