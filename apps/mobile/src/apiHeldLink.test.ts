import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  isAvailableAsync: async () => true,
  setItemAsync: async () => {},
  getItemAsync: async () => 'stored-refresh',
  deleteItemAsync: async () => {},
}));
vi.mock('expo-router', () => ({ router: { replace: () => {} } }));
vi.mock('expo-localization', () => ({ getCalendars: () => [] }));
vi.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: () => new Promise(() => {}),
}));
vi.mock('./appAgent.ts', () => ({ appAgent: 'Soirely/test' }));
vi.mock('./colourScheme.ts', () => ({
  readsMe: () => false,
  heardFrom: (answer: unknown) => answer,
}));
vi.mock('./config.ts', () => ({ config: { apiBaseUrl: 'http://api.test' } }));
vi.mock('./i18n/index.ts', () => ({ currentLocale: () => 'en', dateLocale: () => 'en-US' }));
vi.mock('./installId.ts', () => ({ installId: () => 'the-install' }));
vi.mock('./steps/signInOver.ts', () => ({ signInOver: () => {} }));

const refused = () => new Response(JSON.stringify({ status: 401 }), { status: 401 });

beforeEach(() => vi.resetModules());
afterEach(() => vi.restoreAllMocks());

describe('a link opened on a stored session, through the real client (sc-150336)', () => {
  it('is held when the API refuses the session and its refresh', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => refused());
    const { holdUntilChecked, takeHeldScreen } = await import('./heldScreen.ts');
    const { checkSession } = await import('./api.ts');
    holdUntilChecked('soirely://notifications');

    checkSession();

    await vi.waitFor(() => expect(takeHeldScreen()).toBe('/notifications'));
  });

  it('holds nothing when a signed-in request is answered before the refusal', async () => {
    const answers = [new Response('{}', { status: 200 }), refused(), refused()];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answers.shift() ?? refused());
    const { holdUntilChecked, takeHeldScreen } = await import('./heldScreen.ts');
    const { tokens } = await import('./tokens.ts');
    const { api } = await import('./api.ts');
    await tokens.save({
      accessToken: 'live',
      refreshExpiresAt: '2027-01-10T00:00:00+00:00',
      sessionId: 's1',
    });
    holdUntilChecked('soirely://notifications');

    await api.me().catch(() => {});
    await api.me().catch(() => {});

    expect(answers).toHaveLength(0);
    expect(tokens.access()).toBeNull();
    expect(takeHeldScreen()).toBeNull();
  });
});
