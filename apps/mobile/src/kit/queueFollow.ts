import {
  type FloorRead,
  type NextView,
  type QueueFollow,
  type QueueMoved,
  QUEUE_UNFOLLOWED,
  followQueue,
} from '@soirely/domain';

export interface QueueHeard {
  follow: QueueFollow;
  /** The last change a lead told this waiter of; `n` tells one from the next. */
  told: (QueueMoved & { n: number }) | null;
}

export const QUEUE_UNHEARD: QueueHeard = { follow: QUEUE_UNFOLLOWED, told: null };

export function hearQueue(
  was: QueueHeard,
  read: FloorRead,
  view: Pick<NextView, 'tray' | 'offer'>,
): QueueHeard {
  const { follow, told } = followQueue(was.follow, read, view);

  return { follow, told: told == null ? was.told : { ...told, n: (was.told?.n ?? 0) + 1 } };
}

/** One per event, so Next, which hears each Floor read, and Floor, which marks the moved table, never disagree. */
export function queueFollower() {
  const heard = new Map<string, QueueHeard>();
  const listeners = new Map<string, Set<() => void>>();
  const changed = (eventId: string) => listeners.get(eventId)?.forEach((one) => one());

  return {
    get: (eventId: string): QueueHeard => heard.get(eventId) ?? QUEUE_UNHEARD,
    hear: (eventId: string, read: FloorRead, view: Pick<NextView, 'tray' | 'offer'>): void => {
      heard.set(eventId, hearQueue(heard.get(eventId) ?? QUEUE_UNHEARD, read, view));
      changed(eventId);
    },
    forget: (eventId: string): void => {
      heard.delete(eventId);
      changed(eventId);
    },
    subscribe: (eventId: string, listener: () => void): (() => void) => {
      const set = listeners.get(eventId) ?? new Set();
      set.add(listener);
      listeners.set(eventId, set);

      return () => set.delete(listener);
    },
  };
}

export const queueFollow = queueFollower();

/** Whether Next shows the toast for this change: once per change, and only while Next is the tab showing. */
export function toastFor(
  told: QueueHeard['told'],
  shownN: number,
  showing: boolean,
): { show: QueueMoved | null; shownN: number } {
  if (told == null || told.n === shownN) return { show: null, shownN };

  return { show: showing ? told : null, shownN: told.n };
}
