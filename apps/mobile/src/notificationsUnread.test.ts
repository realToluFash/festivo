import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { LiveNotifications } from './liveNotifications.ts';

const live = vi.hoisted(() => ({
  followed: [] as { userId: string; handlers: LiveNotifications; stop: () => void }[],
}));
const api = vi.hoisted(() => ({
  notifications: vi.fn(async (): Promise<{ unreadCount: number; unreadVersion: number }> => ({
    unreadCount: 3,
    unreadVersion: 1,
  })),
}));
const effects = vi.hoisted(() => ({
  cleanups: [] as (() => void)[],
  snapshot: (): number => Number.NaN,
}));

const signedIn = vi.hoisted(() => ({ id: 'u1' }));

vi.mock('./api.ts', () => ({ api }));
vi.mock('./signedIn.ts', () => ({ useSignedIn: () => ({ account: { id: signedIn.id } }) }));
vi.mock('./liveNotifications.ts', () => ({
  followNotifications: (userId: string, handlers: LiveNotifications) => {
    const stop = vi.fn();
    live.followed.push({ userId, handlers, stop });
    return stop;
  },
}));
vi.mock('react', () => ({
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup != null) effects.cleanups.push(cleanup);
  },
  useRef: <T>(value: T) => ({ current: value }),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => number) => {
    effects.snapshot = snapshot;
    return snapshot();
  },
}));

const { forgetUnread, holdUnreadForReadAll, setUnread, useArrivals, useUnread } =
  await import('./notificationsUnread.ts');

/** A count the server worked out at `version`; a higher one is newer (sc-21805). */
function counted(unreadCount: number, unreadVersion = 0) {
  return { unreadCount, unreadVersion };
}

/** The count as the bells show it, without mounting another one. */
function shown(): number {
  return effects.snapshot();
}

const item = {
  id: 'n1',
  category: 'event_day' as const,
  title: '2 replies waiting',
  lines: [],
  eventId: null,
  eventName: null,
  eventAvailable: true,
  place: null,
  read: false,
  muted: false,
  createdAt: '2026-10-29T10:00:00Z',
};

describe("the bell's count, live (sc-3980)", () => {
  beforeEach(() => {
    effects.cleanups.splice(0).forEach((cleanup) => cleanup());
    live.followed.length = 0;
    signedIn.id = 'u1';
    holdUnreadForReadAll(false);
    forgetUnread();
  });

  it('opens one line to the hub for every bell on screen, and closes it with the last', () => {
    useUnread();
    useUnread();

    expect(live.followed).toHaveLength(1);
    expect(live.followed[0]?.userId).toBe('u1');

    effects.cleanups.pop()?.();
    expect(live.followed[0]?.stop).not.toHaveBeenCalled();
    effects.cleanups.splice(0).forEach((cleanup) => cleanup());
    expect(live.followed[0]?.stop).toHaveBeenCalledTimes(1);
  });

  it("takes the server's count with each arrival, and hands every one to the feed, a second raise of the same item too (sc-21785)", () => {
    useUnread();
    setUnread(counted(91));
    const arrivals = vi.fn();
    useArrivals(arrivals);
    const handlers = live.followed[0]?.handlers;
    const raised = { ...item, title: 'Ada Obi changed the event' };

    handlers?.onItem({ item, ...counted(91, 1) });
    handlers?.onItem({ item: raised, ...counted(91, 2) });
    expect(shown()).toBe(91);

    handlers?.onItem({ item: { ...item, id: 'n2' }, ...counted(92, 3) });

    expect(shown()).toBe(92);
    expect(arrivals).toHaveBeenCalledTimes(3);
    expect(arrivals).toHaveBeenNthCalledWith(2, { item: raised, ...counted(91, 2) });
  });

  it('reads the count again after a gap, and has the feed read itself', async () => {
    useUnread();
    await vi.waitFor(() => expect(shown()).toBe(3));
    const arrivals = vi.fn();
    useArrivals(arrivals);
    api.notifications.mockResolvedValueOnce(counted(5, 2));

    live.followed[0]?.handlers.onGap();
    await vi.waitFor(() => expect(shown()).toBe(5));

    expect(arrivals).toHaveBeenCalledWith('reread');
  });

  it('sets aside a count read again after a gap that the server worked out before an arrival it delivered first (sc-21805)', async () => {
    useUnread();
    await vi.waitFor(() => expect(shown()).toBe(3));
    let stale: (answer: { unreadCount: number; unreadVersion: number }) => void = () => undefined;
    api.notifications.mockImplementationOnce(() => new Promise((resolve) => (stale = resolve)));

    live.followed[0]?.handlers.onGap();
    live.followed[0]?.handlers.onItem({ item: { ...item, id: 'n7' }, ...counted(4, 3) });
    stale(counted(3, 2));
    await Promise.resolve();

    expect(shown()).toBe(4);
  });

  it("follows a read made in the member's other session, and hands it to the feed", () => {
    useUnread();
    setUnread(counted(4));
    const arrivals = vi.fn();
    useArrivals(arrivals);

    live.followed[0]?.handlers.onRead({ id: 'n1', ...counted(3, 1) });

    expect(shown()).toBe(3);
    expect(arrivals).toHaveBeenCalledWith({ read: { id: 'n1', ...counted(3, 1) } });
  });

  it("hands a member's own rewrite to the feed as a read, with the count unchanged (sc-21643)", () => {
    useUnread();
    setUnread(counted(2));
    const arrivals = vi.fn();
    useArrivals(arrivals);
    const updated = { ...item, lines: ['The venue is now Hall B (was Hall A).'] };

    live.followed[0]?.handlers.onRead({ id: 'n1', ...counted(2, 1), updated });

    expect(shown()).toBe(2);
    expect(arrivals).toHaveBeenCalledExactlyOnceWith({
      read: { id: 'n1', ...counted(2, 1), updated },
    });
  });

  it('starts from nothing when another account signs in on the phone', () => {
    useUnread();
    setUnread(counted(12, 9));
    effects.cleanups.splice(0).forEach((cleanup) => cleanup());
    api.notifications.mockImplementationOnce(() => new Promise(() => undefined));
    signedIn.id = 'u2';

    expect(useUnread()).toBe(0);
  });

  it.each([
    [
      'two arrivals',
      (h: LiveNotifications) => h.onItem({ item: { ...item, id: 'n8' }, ...counted(5, 7) }),
      (h: LiveNotifications) => h.onItem({ item: { ...item, id: 'n9' }, ...counted(6, 8) }),
      6,
    ],
    [
      'an arrival and a read',
      (h: LiveNotifications) => h.onItem({ item: { ...item, id: 'n8' }, ...counted(5, 7) }),
      (h: LiveNotifications) => h.onRead({ id: 'n1', ...counted(4, 8) }),
      4,
    ],
    [
      'a read and a removal',
      (h: LiveNotifications) => h.onRead({ id: 'n1', ...counted(3, 7) }),
      (h: LiveNotifications) => h.onRead({ id: 'n2', ...counted(2, 8), removed: true }),
      2,
    ],
    [
      'Mark all read and an arrival',
      (h: LiveNotifications) => h.onRead({ id: null, ...counted(0, 7) }),
      (h: LiveNotifications) => h.onItem({ item: { ...item, id: 'n9' }, ...counted(1, 8) }),
      1,
    ],
  ])(
    'ends on the newer count when %s are delivered in the reverse of the order they were published (sc-21805)',
    (_pair, older, newer, count) => {
      useUnread();
      setUnread(counted(4, 6));
      const handlers = live.followed[0]?.handlers as LiveNotifications;
      const arrivals = vi.fn();
      useArrivals(arrivals);

      newer(handlers);
      older(handlers);

      expect(shown()).toBe(count);
      expect(arrivals).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps the frame's bell at none while the member's own Mark all read is unanswered, and drops a count worked out before its answer (sc-21805)", () => {
    useUnread();
    setUnread(counted(2, 9));
    const handlers = live.followed[0]?.handlers as LiveNotifications;

    setUnread(counted(0, 10));
    holdUnreadForReadAll(true);
    handlers.onItem({ item: { ...item, id: 'n8' }, ...counted(3, 11) });
    expect(shown()).toBe(0);

    setUnread(counted(0, 12));
    holdUnreadForReadAll(false);
    expect(shown()).toBe(0);
  });

  it('takes a count set aside during Mark all read when the server worked it out after the answer (sc-21805)', () => {
    useUnread();
    setUnread(counted(0, 10));
    const handlers = live.followed[0]?.handlers as LiveNotifications;

    holdUnreadForReadAll(true);
    handlers.onItem({ item: { ...item, id: 'n9' }, ...counted(1, 13) });
    expect(shown()).toBe(0);

    setUnread(counted(0, 12));
    holdUnreadForReadAll(false);
    expect(shown()).toBe(1);
  });
});
