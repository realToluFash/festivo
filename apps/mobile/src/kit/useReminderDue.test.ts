import { ApiError, type DueNow } from '@soirely/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';
import type { ReminderDueSeen } from './reminderDue.ts';

const held = vi.hoisted(() => ({
  seen: null as unknown,
  answers: [] as (() => Promise<unknown>)[],
  follower: null as TopicFollower | null,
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
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock('../api.ts', () => ({
  api: {
    dueNow: () => (held.answers.shift() ?? (() => new Promise(() => undefined)))(),
    budgetSubscription: () => Promise.resolve({}),
  },
}));
vi.mock('../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return { stop: () => undefined, reconnect: () => undefined };
  },
}));
vi.mock('./useBudget.ts', () => ({ topicsOf: (eventId: string) => `budget/${eventId}` }));

const { useReminderDue } = await import('./useReminderDue.ts');

const sheet: DueNow = {
  sentOn: '2026-12-07',
  readOnly: false,
  events: [{ id: 'e1', name: 'Wedding', currency: 'GBP', today: '2026-12-08' }],
  rows: [],
};
const answer = (value: unknown) => () => Promise.resolve(value);
const refuse = (error: unknown) => () => Promise.reject(error);
const status = (code: number) =>
  new ApiError({ type: 'about:blank', title: 'No', status: code } as ConstructorParameters<
    typeof ApiError
  >[0]);
const seen = () => held.seen as ReminderDueSeen;
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("useReminderDue, with Soirely's answer stubbed (sc-102309)", () => {
  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.seen = null;
    held.answers = [];
  });

  it('shows the rows, live, once the read answers', async () => {
    held.answers = [answer(sheet)];
    useReminderDue('r1');
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', sheet, live: true, getting: false });
  });

  it('answers a 404 with not found', async () => {
    held.answers = [refuse(status(404))];
    useReminderDue('r1');
    await settle();

    expect(seen()).toEqual({ kind: 'notFound' });
  });

  it('says the payments did not load when the first read fails', async () => {
    held.answers = [refuse(status(500))];
    useReminderDue('r1');
    await settle();

    expect(seen()).toEqual({ kind: 'failed' });
  });

  it('keeps the rows and is no longer live when the line drops, and reads again on a gap', async () => {
    held.answers = [answer(sheet)];
    const { read } = useReminderDue('r1');
    await settle();
    useReminderDue('r1');
    held.follower?.onDrop?.();

    expect(seen()).toMatchObject({ kind: 'shown', live: false });

    held.answers = [refuse(status(503))];
    read();
    expect(seen()).toMatchObject({ kind: 'shown', live: false, getting: true });
    await settle();

    expect(seen()).toMatchObject({ kind: 'shown', live: false, getting: false, failed: true });
  });
});
