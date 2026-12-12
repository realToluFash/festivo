import { NO_ANSWER_MS, SERVICE_SILENCE_MS } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';

const held = vi.hoisted(() => ({
  follower: null as TopicFollower | null,
  reconnects: 0,
  cleanups: [] as (() => void)[],
  room: [] as (AbortSignal | undefined)[],
  subscribed: [] as (AbortSignal | undefined)[],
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
vi.mock('../api.ts', () => ({
  api: {
    event: () => new Promise(() => undefined),
    serviceRoom: (_id: string, init?: { signal?: AbortSignal }) => {
      held.room.push(init?.signal);

      return new Promise(() => undefined);
    },
    serviceSubscription: (_id: string, init?: { signal?: AbortSignal }) => {
      held.subscribed.push(init?.signal);

      return Promise.resolve({});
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

const { useServiceRoom } = await import('./useServiceRoom.ts');

describe('useServiceRoom', () => {
  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    vi.useRealTimers();
  });

  it(`lets go of the room's read once it goes unanswered for ${NO_ANSWER_MS / 1000} s (sc-106642)`, async () => {
    vi.useFakeTimers();
    held.room = [];
    useServiceRoom('e1');

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 1);
    expect(held.room.map((signal) => signal?.aborted)).toEqual([false]);

    await vi.advanceTimersByTimeAsync(1);
    expect(held.room[0]?.aborted).toBe(true);
  });

  it("hands its line's signal to the service topic's subscription (sc-106642)", async () => {
    useServiceRoom('e1');
    const line = new AbortController();
    held.subscribed = [];
    await held.follower?.subscribe(line.signal);

    expect(held.subscribed).toEqual([line.signal]);
  });

  it('opens its line again when service is on and nothing comes on it for 20 seconds (sc-106642)', async () => {
    vi.useFakeTimers();
    held.reconnects = 0;
    useServiceRoom('e1');
    held.follower?.onData(JSON.stringify({ type: 'phase', phase: 'on' }));

    await vi.advanceTimersByTimeAsync(SERVICE_SILENCE_MS - 1);
    expect(held.reconnects).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(held.reconnects).toBe(1);
  });
});
