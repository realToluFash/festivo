import { ApiError } from '@soirely/api-client';
import { connection } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';
import { staleOf } from './budgetView.ts';
import { heldLineKey } from './payerSends.ts';
import type { BudgetSeen } from './useBudget.ts';

const held = vi.hoisted(() => ({
  seen: null as unknown,
  online: true,
  reply: null as Promise<unknown> | null,
  kept: null as unknown,
  follower: null as TopicFollower | null,
  app: null as ((next: string) => void) | null,
  cleanups: [] as (() => void)[],
}));

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useRef: <T>(current: T) => ({ current }),
  useState: <T>(initial: T) => {
    held.seen ??= initial;

    return [
      held.seen,
      (next: T | ((was: T) => T)) => {
        held.seen = typeof next === 'function' ? (next as (was: T) => T)(held.seen as T) : next;
      },
    ];
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (next: string) => void) => {
      held.app = listener;

      return { remove: () => undefined };
    },
  },
}));
const reached = () =>
  held.reply ??
  (held.online ? Promise.resolve({}) : Promise.reject(new TypeError('Network request failed')));
vi.mock('../api.ts', () => ({
  api: {
    budget: reached,
    againstPlan: reached,
    quotes: reached,
    payers: reached,
    budgetSubscription: () => Promise.resolve({}),
  },
}));
vi.mock('../followTopic.ts', () => ({
  followTopic: (_topics: string[], follower: TopicFollower) => {
    held.follower = follower;

    return { stop: () => undefined, reconnect: () => undefined };
  },
}));
vi.mock('./budgetStore.ts', () => ({
  keepFigures: () => Promise.resolve(),
  keptFigures: () => Promise.resolve(held.kept),
  forgetFigures: () => Promise.resolve(),
}));

const { useBudget } = await import('./useBudget.ts');

const seen = () => held.seen as BudgetSeen;
const settle = () => new Promise((done) => setTimeout(done, 0));
const marked = () => {
  const now = seen();

  return now.kind === 'shown' && now.live && now.liveMark === true;
};

describe('useBudget, the Live mark (sc-93, Decided 10 Dec 2026, #144325)', () => {
  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.seen = null;
    held.online = true;
    held.reply = null;
    connection.deviceOnline();
    held.kept = null;
  });

  it('is not shown when the Budget first opens, though the figures are live', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', live: true });
    expect(marked()).toBe(false);
  });

  it('is not shown when the line first opens, its first gap, before the first fetch answers', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    held.follower?.onGap();
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', live: true });
    expect(marked()).toBe(false);
  });

  it('is not shown on first open over figures kept on the device either', async () => {
    held.kept = { at: '2026-12-10T09:00:00Z' };
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', live: true });
    expect(marked()).toBe(false);
  });

  it('appears once a live change has arrived', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();
    held.follower?.onData('{}');
    await settle();

    expect(marked()).toBe(true);
  });

  it('goes with the connection, and returns once the fetch after the gap has succeeded', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();
    held.follower?.onData('{}');
    await settle();
    held.follower?.onDrop?.();

    expect(marked()).toBe(false);

    held.online = false;
    held.follower?.onGap();
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', live: false });
    expect(marked()).toBe(false);

    held.online = true;
    held.follower?.onGap();
    await settle();

    expect(marked()).toBe(true);
  });

  it('appears after the app comes back from the background, once the fetch has succeeded', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();
    held.app?.('background');

    expect(marked()).toBe(false);

    held.app?.('active');
    await settle();

    expect(marked()).toBe(true);
  });

  it('does not appear when the app returns to the foreground without having left it', async () => {
    useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();
    held.app?.('active');
    await settle();

    expect(marked()).toBe(false);
  });

  it('shows the empty offline state when the first fetch finishes after the device goes offline', async () => {
    const late = Promise.withResolvers<unknown>();
    held.reply = late.promise;
    useBudget({ id: 'e1', organisationId: 'o1' });
    expect(seen()).toEqual({ kind: 'loading' });

    connection.deviceOffline();
    late.resolve({});
    await settle();
    expect(seen()).toEqual({ kind: 'never' });

    held.reply = null;
    connection.deviceOnline();
    await settle();
    expect(seen()).toMatchObject({ kind: 'shown', live: true });
  });

  it('keeps the budget offline when an in-flight refresh succeeds after the device goes offline', async () => {
    const { retry } = useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();
    expect(seen()).toMatchObject({ kind: 'shown', live: true });

    const late = Promise.withResolvers<unknown>();
    held.reply = late.promise;
    retry();
    connection.deviceOffline();
    late.resolve({});
    await settle();

    const now = seen();
    if (now.kind !== 'shown') throw new Error('Expected the last figures to stay visible');
    expect(now.live).toBe(false);
    expect(staleOf(now)).toEqual({ notUpdated: false, tryAgain: false, getting: false });
    expect(heldLineKey(now.failed === true)).toBe('eventBudget.payers.needsConnection');
  });

  it('switches the strip and held Send from a failed refresh to offline and reconnecting', async () => {
    const { retry } = useBudget({ id: 'e1', organisationId: 'o1' });
    await settle();

    const error = new ApiError({ type: 'about:blank', title: 'Server error', status: 500 });
    held.reply = Promise.reject(error);
    retry();
    await settle();
    expect(seen()).toMatchObject({ kind: 'shown', live: false, failed: true, getting: false });

    const late = Promise.withResolvers<unknown>();
    held.reply = late.promise;
    retry();
    expect(seen()).toMatchObject({ kind: 'shown', live: false, failed: true, getting: true });

    connection.deviceOffline();
    const expectOffline = (getting: boolean) => {
      const now = seen();
      if (now.kind !== 'shown') throw new Error('Expected the last figures to stay visible');
      expect(staleOf(now)).toEqual({ notUpdated: false, tryAgain: false, getting });
      expect(heldLineKey(now.failed === true)).toBe('eventBudget.payers.needsConnection');
    };
    expectOffline(false);

    late.reject(error);
    await settle();
    expectOffline(false);

    const fresh = Promise.withResolvers<unknown>();
    held.reply = fresh.promise;
    connection.deviceOnline();
    expectOffline(true);

    fresh.resolve({});
    await settle();
    expect(seen()).toMatchObject({ kind: 'shown', live: true, failed: false, getting: false });
  });
});
