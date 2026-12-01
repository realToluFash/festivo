import { type KeptServiceTap, keptServiceTap, memoryServiceTapStore } from '@soirely/api-client';
import type { ConnectionChange } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';

const held = vi.hoisted(() => ({
  appState: null as ((next: string) => void) | null,
  network: null as ((change: ConnectionChange) => void) | null,
  follower: null as TopicFollower | null,
  cleanups: [] as (() => void)[],
  store: null as unknown,
  floor: (() => new Promise(() => undefined)) as () => Promise<unknown>,
  sent: [] as string[],
}));

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useMemo: <T>(make: () => T) => make(),
  useState: <T>(initial: T) => [initial, () => undefined],
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_type: 'change', listener: (next: string) => void) => {
      held.appState = listener;

      return { remove: () => (held.appState = null) };
    },
  },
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
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
vi.mock('../api.ts', () => ({
  api: {
    serviceFloor: () => held.floor(),
    serviceSubscription: () => Promise.resolve({}),
    sendServiceTap: (tap: KeptServiceTap) => {
      held.sent.push(tap.key);

      return Promise.resolve({});
    },
  },
}));
vi.mock('../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return { stop: () => (held.follower = null) };
  },
}));
vi.mock('./serviceTaps.ts', () => ({ storedServiceTaps: () => held.store }));

const { useFloor } = await import('./useFloor.ts');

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

describe('useFloor', () => {
  beforeEach(async () => {
    held.sent = [];
    held.cleanups = [];
    held.floor = () => new Promise(() => undefined);
    held.store = memoryServiceTapStore([tap('a')]);
    useFloor('e1');
    await settled();
    held.sent = [];
  });

  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
  });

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

  it("sends the kept tap when Floor's read answers", async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.floor = () => Promise.resolve({ courses: [], requests: [] });
    useFloor('e1');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('stops sending at those moments once Floor is left', async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];

    expect([held.appState, held.network, held.follower]).toEqual([null, null, null]);
  });
});
