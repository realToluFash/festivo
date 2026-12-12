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
