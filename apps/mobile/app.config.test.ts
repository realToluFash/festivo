import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import configPlugins, { type AndroidConfig } from 'expo/config-plugins';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type AndroidManifest = AndroidConfig.Manifest.AndroidManifest;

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

describe('the camera the door scanner opens (sc-223730)', () => {
  // An android/ left by an earlier prebuild would be read in place of the template.
  let emptyProject: string;

  beforeEach(async () => {
    emptyProject = await mkdtemp(join(tmpdir(), 'soirely-config-'));
  });

  afterEach(async () => {
    await rm(emptyProject, { recursive: true });
  });

  async function compiled(platform: 'android' | 'ios') {
    vi.resetModules();
    const { default: config } = await import('./app.config.ts');
    const { compileModsAsync, withPlugins } = configPlugins;
    const withRoot = {
      ...config,
      _internal: { projectRoot: fileURLToPath(new URL('.', import.meta.url)) },
    };

    const plugins = config.plugins as Parameters<typeof withPlugins>[1];

    return compileModsAsync(withPlugins(withRoot, plugins), {
      projectRoot: emptyProject,
      platforms: [platform],
      introspect: true,
      ignoreExistingNativeFiles: true,
    });
  }

  it('is asked for in the Android manifest, and the microphone is kept out', async () => {
    const { _internal } = await compiled('android');
    const { manifest } = _internal?.modResults.android.manifest as AndroidManifest;
    const entries = (name: string) =>
      (manifest['uses-permission'] ?? [])
        .map((permission) => permission.$)
        .filter((permission) => permission['android:name'] === `android.permission.${name}`);

    expect(entries('CAMERA')).toEqual([{ 'android:name': 'android.permission.CAMERA' }]);
    expect(entries('RECORD_AUDIO')).toEqual([
      { 'android:name': 'android.permission.RECORD_AUDIO', 'tools:node': 'remove' },
    ]);
  });

  it('keeps its reason on iOS', async () => {
    const { ios } = await compiled('ios');

    expect(ios?.infoPlist?.NSCameraUsageDescription).toBe(
      'Soirely uses the camera to scan the codes guests show at the door.',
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

describe('the door code links the Android app takes (sc-224301)', () => {
  let emptyProject: string;

  beforeEach(async () => {
    emptyProject = await mkdtemp(join(tmpdir(), 'soirely-config-'));
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(emptyProject, { recursive: true });
  });

  async function activities() {
    vi.resetModules();
    const { default: config } = await import('./app.config.ts');
    const { AndroidConfig, compileModsAsync } = configPlugins;
    const compiled = await compileModsAsync(
      AndroidConfig.IntentFilters.withAndroidIntentFilters(config),
      {
        projectRoot: emptyProject,
        platforms: ['android'],
        introspect: true,
        ignoreExistingNativeFiles: true,
      },
    );
    const { manifest } = compiled._internal?.modResults.android.manifest as AndroidManifest;

    return manifest.application?.[0]?.activity ?? [];
  }

  type Activity = Awaited<ReturnType<typeof activities>>[number];

  const verified = (activity: Activity | undefined) =>
    (activity?.['intent-filter'] ?? [])
      .filter((filter) => filter.$?.['android:autoVerify'] === 'true')
      .map((filter) => filter.data?.map((data) => data.$));

  const named = (all: Activity[], name: string) =>
    all.find((activity) => activity.$['android:name'] === name);

  it('claims one eight-character segment, and leaves the provider returns as they were', async () => {
    vi.stubEnv('EXPO_PUBLIC_WEB_URL', 'https://qa.soirely.com');
    vi.stubEnv('EXPO_PUBLIC_APPLE_APP_LINK', 'https://qa.soirely.com/oauth/apple/app');
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_APP_LINK', 'https://qa.soirely.com/oauth/google/app');

    const host = { 'android:scheme': 'https', 'android:host': 'qa.soirely.com' };

    expect(verified(named(await activities(), '.MainActivity'))).toEqual([
      [{ ...host, 'android:pathPrefix': '/oauth/apple/app' }],
      [{ ...host, 'android:pathPrefix': '/oauth/google/app' }],
      [
        { ...host, 'android:path': '/d/UUUUUUUU' },
        { ...host, 'android:pathAdvancedPattern': '/d/[^/]{8}' },
      ],
    ]);
  });

  it('has DoorLinkActivity sort eight characters before Android 12', async () => {
    vi.stubEnv('EXPO_PUBLIC_WEB_URL', 'https://qa.soirely.com');

    const sorter = named(await activities(), 'expo.modules.doorlink.DoorLinkActivity');

    expect(sorter?.$['android:enabled']).toBe('@bool/soirely_door_link_before_android_12');
    expect(verified(sorter)).toEqual([
      [
        {
          'android:scheme': 'https',
          'android:host': 'qa.soirely.com',
          'android:pathPattern': '/d/........',
        },
      ],
    ]);
  });

  it.each([
    ['values', 'true'],
    ['values-v31', 'false'],
  ])('sets DoorLinkActivity in %s to %s', async (directory, enabled) => {
    const resource = new URL(
      `./modules/door-link/android/src/main/res/${directory}/door_link.xml`,
      import.meta.url,
    );

    expect(await readFile(resource, 'utf8')).toContain(
      `<bool name="soirely_door_link_before_android_12">${enabled}</bool>`,
    );
  });

  it('claims nothing where the web has no https address', async () => {
    vi.stubEnv('EXPO_PUBLIC_WEB_URL', undefined);

    const all = await activities();

    expect(named(all, 'expo.modules.doorlink.DoorLinkActivity')).toBeUndefined();
    expect(verified(named(all, '.MainActivity'))).toEqual([]);
  });
});
