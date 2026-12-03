import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
} from '@soirely/api-client';
import { type ConnectionChange, type Freshness, SERVICE_SILENCE_MS } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';

const held = vi.hoisted(() => ({
  appState: null as ((next: string) => void) | null,
  network: null as ((change: ConnectionChange) => void) | null,
  follower: null as TopicFollower | null,
  reconnects: 0,
  cleanups: [] as (() => void)[],
  store: null as unknown,
  floor: (() => new Promise(() => undefined)) as () => Promise<unknown>,
  sent: [] as string[],
  answers: true as boolean | 'refused',
  freshness: null as Freshness | null,
  states: [] as unknown[],
}));

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useMemo: <T>(make: () => T) => make(),
  useState: <T>(initial: T) => {
    const slot = held.states.push(initial) - 1;

    return [
      initial,
      (next: T | ((was: T) => T)) => {
        const now =
          typeof next === 'function' ? (next as (was: T) => T)(held.states[slot] as T) : next;
        held.states[slot] = now;
        if (now != null && typeof now === 'object' && 'state' in now)
          held.freshness = now as Freshness;
      },
    ];
  },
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

      if (held.answers === 'refused')
        return Promise.reject(
          new ApiError({
            type: 'https://soirely.com/errors/undo_expired',
            title: 'undo_expired',
            status: 409,
          }),
        );

      return held.answers ? Promise.resolve({}) : Promise.reject(new TypeError('Network failed'));
    },
  },
}));
vi.mock('../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return {
      stop: () => (held.follower = null),
      reconnect: () => (held.reconnects += 1),
    };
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
    held.answers = true;
    held.freshness = null;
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

  it("shows a refused tap's line on every Floor on the event, not only the one whose send ran", async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.states = [];
    useFloor('e1');
    useFloor('e1');
    await settled();
    held.answers = 'refused';

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    await settled();

    const shown = held.states.filter(
      (state) => Array.isArray(state) && state.some((line) => line?.kind === 'undoExpired'),
    );
    expect(held.sent).toEqual(['a']);
    expect(shown).toEqual([[{ kind: 'undoExpired' }], [{ kind: 'undoExpired' }]]);
  });

  it('stops sending at those moments once Floor is left', async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];

    expect([held.appState, held.network, held.follower]).toEqual([null, null, null]);
  });
});

describe("Floor's strip", () => {
  const on = () => Promise.resolve({ courses: [], requests: [] });

  beforeEach(() => {
    held.sent = [];
    held.cleanups = [];
    held.answers = true;
    held.freshness = null;
    held.floor = on;
  });

  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
  });

  it('turns back to Connected on the first message after the stream reopens', async () => {
    held.store = memoryServiceTapStore();
    useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    held.follower?.onDrop?.();
    expect(held.freshness?.state).toBe('noConnection');

    held.follower?.onGap();
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));

    expect(held.freshness?.state).toBe('connected');
  });

  it('opens its line again when service is on and nothing comes on it for 20 seconds (sc-106642)', async () => {
    vi.useFakeTimers();
    held.reconnects = 0;
    held.store = memoryServiceTapStore();
    useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    await vi.advanceTimersByTimeAsync(SERVICE_SILENCE_MS - 1);
    expect(held.reconnects).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(held.reconnects).toBe(1);
    expect(held.freshness?.state).toBe('noConnection');
    vi.useRealTimers();
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    held.store = memoryServiceTapStore([tap('a')]);
    held.answers = false;
    held.floor = () => Promise.reject(new TypeError('Network failed'));
    useFloor('e1');
    await settled();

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
