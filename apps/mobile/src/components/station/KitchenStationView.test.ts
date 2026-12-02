import { type KeptServiceTap, keptServiceTap, memoryServiceTapStore } from '@soirely/api-client';
import type { ConnectionChange, Freshness } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../../followTopic.ts';

const held = vi.hoisted(() => ({
  appState: null as ((next: string) => void) | null,
  network: null as ((change: ConnectionChange) => void) | null,
  follower: null as TopicFollower | null,
  cleanups: [] as (() => void)[],
  store: null as unknown,
  stations: (() => new Promise(() => undefined)) as () => Promise<unknown>,
  sent: [] as string[],
  answers: true,
  freshness: null as Freshness | null,
}));

const FRESHNESS_STATES: readonly unknown[] = ['connected', 'noConnection', 'notStarted'];

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useMemo: <T>(make: () => T) => make(),
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T | (() => T)) => [
    typeof initial === 'function' ? (initial as () => T)() : initial,
    (next: T) => {
      if (
        next != null &&
        typeof next === 'object' &&
        FRESHNESS_STATES.includes(Reflect.get(next, 'state'))
      )
        held.freshness = next as unknown as Freshness;
    },
  ],
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_type: 'change', listener: (next: string) => void) => {
      held.appState = listener;

      return { remove: () => (held.appState = null) };
    },
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: { create: <T>(styles: T) => styles },
}));
vi.mock('@soirely/domain', async (actual) => ({
  ...(await actual<typeof import('@soirely/domain')>()),
  connection: {
    subscribe: (listener: (change: ConnectionChange) => void) => {
      held.network = listener;

      return () => (held.network = null);
    },
  },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
vi.mock('../../api.ts', () => ({
  api: {
    kitchenStations: () => held.stations(),
    serviceSubscription: () => Promise.resolve({}),
    sendServiceTap: (tap: KeptServiceTap) => {
      held.sent.push(tap.key);

      return held.answers ? Promise.resolve({}) : Promise.reject(new TypeError('Network failed'));
    },
  },
}));
vi.mock('../../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return { stop: () => (held.follower = null) };
  },
}));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../../kit/serverNow.ts', () => ({
  useServerNow: () => new Date('2027-03-06T19:00:00Z'),
  useServerNowAt: () => new Date('2027-03-06T19:00:00Z'),
}));
vi.mock('../../kit/serviceTaps.ts', () => ({ storedServiceTaps: () => held.store }));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ account: null }) }));
vi.mock('../NightCards.tsx', () => ({ Glyph: 'Glyph' }));
vi.mock('../ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('../Sheet.tsx', () => ({ Sheet: 'Sheet' }));
vi.mock('../Text.tsx', () => ({ Text: 'Text' }));
vi.mock('../useShownTitle.ts', () => ({ useShownTitle: () => undefined }));
vi.mock('./StationParts.tsx', () => new Proxy({}, { get: (_parts, name) => name }));

const { KitchenStationView } = await import('./KitchenStationView.tsx');

function tap(key: string): KeptServiceTap {
  return keptServiceTap(
    'e1',
    { kind: 'check', trayId: `t-${key}` },
    { plates: { p1: 'dishing' } },
    key,
    new Date('2027-03-06T19:00:00Z'),
  );
}

async function settled(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

function leave(): void {
  for (const cleanup of held.cleanups) cleanup();
  held.cleanups = [];
}

async function open(): Promise<void> {
  KitchenStationView({ eventId: 'e1', kind: 'phone', onBack: () => undefined });
  await settled();
  held.sent = [];
}

describe('KitchenStationView', () => {
  beforeEach(async () => {
    held.answers = true;
    held.freshness = null;
    held.stations = () => new Promise(() => undefined);
    held.store = memoryServiceTapStore([tap('a')]);
    await open();
  });

  afterEach(leave);

  it('sends the kept tap when the app comes back to the front', async () => {
    held.appState?.('background');
    held.appState?.('active');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it("sends the kept tap when the device's network returns", async () => {
    held.network?.('deviceBack');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('sends the kept tap at a heartbeat on the service topic', async () => {
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('sends the kept tap when the service line opens after a gap', async () => {
    held.follower?.onGap();
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it("sends the kept tap when the station's read answers", async () => {
    leave();
    held.stations = () => Promise.resolve({ fired: [], stations: [], yours: null });
    KitchenStationView({ eventId: 'e1', kind: 'phone', onBack: () => undefined });
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('stops sending at those moments once the station is left', () => {
    leave();

    expect([held.appState, held.network, held.follower]).toEqual([null, null, null]);
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    leave();
    held.answers = false;
    held.stations = () => Promise.reject(new TypeError('Network failed'));
    await open();

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.answers = true;
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent.at(-1)).toBe('a');
    expect(held.freshness?.state).toBe('connected');
  });
});
