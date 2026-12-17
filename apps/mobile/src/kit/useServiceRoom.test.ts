import { type Freshness, NO_ANSWER_MS, SERVICE_SILENCE_MS } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';

const held = vi.hoisted(() => ({
  follower: null as TopicFollower | null,
  reconnects: 0,
  cleanups: [] as (() => void)[],
  room: [] as (AbortSignal | undefined)[],
  subscribed: [] as (AbortSignal | undefined)[],
  answer: (): Promise<unknown> => new Promise(() => undefined),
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
    const at = held.states.push(initial) - 1;

    return [
      initial,
      (next: T | ((was: T) => T)) => {
        held.states[at] =
          typeof next === 'function' ? (next as (was: T) => T)(held.states[at] as T) : next;
      },
    ];
  },
}));
vi.mock('../api.ts', () => ({
  api: {
    event: () => new Promise(() => undefined),
    serviceRoom: (_id: string, init?: { signal?: AbortSignal }) => {
      held.room.push(init?.signal);

      return held.answer();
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
    held.answer = () => new Promise(() => undefined);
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

  it('turns the strip to No connection when only the API stops, heartbeats or not (sc-34107)', async () => {
    vi.useFakeTimers();
    held.states = [];
    held.answer = () => Promise.resolve({ phase: 'on' });
    useServiceRoom('e1');
    const at = held.states.findIndex(
      (one) => typeof one === 'object' && one != null && 'waiting' in one,
    );
    const freshness = () => held.states[at] as Freshness;
    await vi.advanceTimersByTimeAsync(0);
    expect(freshness().state).toBe('connected');

    held.answer = () => Promise.reject(new Error('down'));
    for (let second = 0; second < 30; second += 10) {
      held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
      await vi.advanceTimersByTimeAsync(10_000);
    }
    const was = freshness();
    expect(freshness().state).toBe('noConnection');

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(freshness()).toEqual(was);
  });
});
