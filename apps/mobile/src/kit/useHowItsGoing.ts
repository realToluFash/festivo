import { realtimeTopic } from '@soirely/api-client';
import type { HowItsGoingRead } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import { readAgainOn } from './queueBoard.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

export type GoingSeen =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; read: HowItsGoingRead };

/** How it's going (sc-34107): read whole from the API, and again on every change to the service, so a change shows within a second; offline it stays as last read. */
export function useHowItsGoing(eventId: string) {
  const [seen, setSeen] = useState<GoingSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      const going = await api.howItsGoing(eventId);
      setSeen({ kind: 'shown', read: going });
    } catch {
      setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);

  useEffect(() => {
    const soon = () => {
      if (timer.current != null) clearTimeout(timer.current);
      timer.current = setTimeout(() => void read(), CHANGE_SETTLES_MS);
    };
    const first = setTimeout(() => void read(), 0);
    const every = setInterval(() => void read(), REREAD_MS);
    const line = followTopic(realtimeTopic('EventService', eventId), {
      subscribe: (signal) => api.serviceSubscription(eventId, { signal }),
      onGap: soon,
      onDrop: () => undefined,
      onData: (data) => {
        if (readAgainOn(data)) soon();
      },
    });

    return () => {
      clearTimeout(first);
      clearInterval(every);
      line.stop();
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [eventId, read]);

  return { seen, readAgain: read };
}
