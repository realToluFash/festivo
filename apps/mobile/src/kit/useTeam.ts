import { ApiError, type TeamRead, realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import { readAgainOn } from './queueBoard.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

export type TeamSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; team: TeamRead };

/** Team for service.manage (sc-36034), read again on every change to the service so a move shows within a second; never asked for without service.manage. */
export function useTeam(eventId: string, manage: boolean) {
  const [seen, setSeen] = useState<TeamSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      setSeen({ kind: 'shown', team: await api.team(eventId) });
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);

  useEffect(() => {
    if (!manage) return;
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
  }, [eventId, manage, read]);

  const keep = useCallback((team: TeamRead) => setSeen({ kind: 'shown', team }), []);

  return { seen: manage ? seen : ({ kind: 'refused' } as const), readAgain: read, keep };
}
