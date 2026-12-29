import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import configPlugins from 'expo/config-plugins';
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

describe('Android predictive Back', () => {
  it('replaces Expo’s disabled flag with the versioned resource in the exported manifest', async () => {
    vi.resetModules();
    const { default: config } = await import('./app.config.ts');
    const { AndroidConfig, compileModsAsync } = configPlugins;
    const compiled = await compileModsAsync(
      AndroidConfig.PredictiveBackGesture.withPredictiveBackGesture(config),
      {
        projectRoot: fileURLToPath(new URL('.', import.meta.url)),
        platforms: ['android'],
        introspect: true,
        ignoreExistingNativeFiles: true,
      },
    );

    expect(compiled._internal).toMatchObject({
      modResults: {
        android: {
          manifest: {
            manifest: {
              application: [
                { $: { 'android:enableOnBackInvokedCallback': '@bool/soirely_predictive_back' } },
              ],
            },
          },
        },
      },
    });
  });

  it.each([
    ['values', 'false'],
    ['values-v37', 'true'],
  ])('sets the flag in %s to %s', async (directory, enabled) => {
    const resource = new URL(
      `./modules/escape-as-back/android/src/main/res/${directory}/predictive_back.xml`,
      import.meta.url,
    );

    expect(await readFile(resource, 'utf8')).toContain(
      `<bool name="soirely_predictive_back">${enabled}</bool>`,
    );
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
