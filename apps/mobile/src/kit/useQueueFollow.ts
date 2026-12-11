import { type FloorRead, nextView } from '@soirely/domain';
import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

import { dateLocale } from '../i18n/index.ts';
import { type QueueHeard, queueFollow } from './queueFollow.ts';

export function useQueueFollow(eventId: string): QueueHeard {
  const subscribe = useCallback(
    (listener: () => void) => queueFollow.subscribe(eventId, listener),
    [eventId],
  );

  return useSyncExternalStore(subscribe, () => queueFollow.get(eventId));
}

/** Next hears each new Floor read for the queue (sc-36033); the queue is followed afresh when Next opens again. */
export function useHearQueue(eventId: string, read: FloorRead | null): void {
  // A layout effect, so the toast paints with the table it names rather than a render after it.
  useLayoutEffect(() => {
    if (read != null) queueFollow.hear(eventId, read, nextView(read, dateLocale()));
  }, [eventId, read]);

  useEffect(() => () => queueFollow.forget(eventId), [eventId]);
}
