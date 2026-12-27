import type { NotificationArrival, NotificationRead, UnreadCount } from '@soirely/api-client';
import { isNewerCount } from '@soirely/domain';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import { api } from './api.ts';
import { followNotifications } from './liveNotifications.ts';
import { useSignedIn } from './signedIn.ts';

export type Arrival = NotificationArrival | { read: NotificationRead } | 'reread';

let unread = 0;
let unreadVersion = 0;
let account = 0;
const listeners = new Set<() => void>();
const arrivals = new Set<(arrival: Arrival) => void>();
let following: { userId: string; bells: number; stop: () => void } | null = null;
let arrivalsSoFar = 0;
let lastUserId: string | null = null;
let readingAll: { setAside: UnreadCount | null } | null = null;

/** The bell's count, shared by the frame's bell and the feed, so reading an item there counts it down here; a count the server worked out before the one held is set aside (sc-21805). */
export function setUnread(count: UnreadCount): void {
  if (!isNewerCount(unreadVersion, count)) return;
  unread = count.unreadCount;
  unreadVersion = count.unreadVersion;
  listeners.forEach((listener) => listener());
}

/** While the member's own Mark all read is unanswered, a live count waits, the newest kept, and the feed's settled count decides whether it still counts. */
export function holdUnreadForReadAll(held: boolean): void {
  const setAside = readingAll?.setAside ?? null;
  readingAll = held ? (readingAll ?? { setAside: null }) : null;
  if (!held && setAside != null) setUnread(setAside);
}

function setLiveUnread(count: UnreadCount): void {
  if (readingAll == null) {
    setUnread(count);
    return;
  }
  const held = readingAll.setAside;
  if (held == null || isNewerCount(held.unreadVersion, count)) readingAll.setAside = count;
}

export function arrivalsSeen(): number {
  return arrivalsSoFar;
}

/** The count starts from nothing, and a count asked for before is dropped. */
export function forgetUnread(): void {
  account += 1;
  unreadVersion = 0;
  if (readingAll != null) readingAll.setAside = null;
  setUnread({ unreadCount: 0, unreadVersion: 0 });
}

/** A count asked for another account on this phone is dropped. */
function reread(): void {
  const asked = account;
  void api.notifications().then(
    (feed) => {
      if (asked === account) setLiveUnread(feed);
    },
    () => undefined,
  );
}

/** A raise keeps the item's id (sc-13214), so each publish reaches the screen, and the count is the server's (sc-21785). */
function arrived(arrival: NotificationArrival): void {
  arrivalsSoFar += 1;
  setLiveUnread(arrival);
  arrivals.forEach((listener) => listener(arrival));
}

/** A read in another of the member's sessions moves the count as an arrival does. */
function readElsewhere(read: NotificationRead): void {
  arrivalsSoFar += 1;
  setLiveUnread(read);
  arrivals.forEach((listener) => listener({ read }));
}

/** Another account on this phone starts from nothing, and a count asked for the last one is dropped. */
function forgetOtherAccount(userId: string): void {
  if (lastUserId != null && lastUserId !== userId) {
    arrivalsSoFar += 1;
    forgetUnread();
  }
  lastUserId = userId;
}

/** Every frame has a bell, so the bells share one line to the hub, open while any of them is on screen. */
function follow(userId: string): () => void {
  forgetOtherAccount(userId);
  if (following?.userId !== userId) {
    following?.stop();
    following = {
      userId,
      bells: 0,
      stop: followNotifications(userId, {
        onItem: arrived,
        onRead: readElsewhere,
        onGap: () => {
          reread();
          arrivals.forEach((listener) => listener('reread'));
        },
      }),
    };
  }
  const mine = following;
  mine.bells += 1;

  return () => {
    mine.bells -= 1;
    if (mine.bells > 0 || following !== mine) return;
    mine.stop();
    following = null;
  };
}

export function useUnread(): number {
  const userId = useSignedIn().account?.id;

  useEffect(reread, []);

  useEffect(() => (userId == null ? undefined : follow(userId)), [userId]);

  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => unread,
  );
}

/** The feed on screen takes each item as it is published, and reads itself again after a gap. */
export function useArrivals(onArrival: (arrival: Arrival) => void): void {
  const latest = useRef(onArrival);

  useEffect(() => {
    latest.current = onArrival;
  });

  useEffect(() => {
    const listener = (arrival: Arrival): void => latest.current(arrival);
    arrivals.add(listener);

    return () => void arrivals.delete(listener);
  }, []);
}
