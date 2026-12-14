import { ApiError, realtimeTopic } from '@soirely/api-client';
import { type SectionQueueRead, newerBoard } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import { type QueueSeen, serviceMessage, withQueue } from './queueBoard.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

/** Each section's queue for service.manage (sc-36033), read again on every change to the service; without service.manage it is never asked for, since the API refuses it. */
export function useQueueBoard(eventId: string, manage: boolean) {
  const [seen, setSeen] = useState<QueueSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      const board = await api.queueBoard(eventId);
      setSeen((was) => ({
        kind: 'shown',
        board: newerBoard(was.kind === 'shown' ? was.board : null, board),
      }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);

  const keep = useCallback(
    (queue: SectionQueueRead) =>
      setSeen((was) =>
        was.kind === 'shown' ? { kind: 'shown', board: withQueue(was.board, queue) } : was,
      ),
    [],
  );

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
        const message = serviceMessage(data);
        if (message.kind === 'queue') keep(message.queue);
        else if (message.kind === 'read') soon();
      },
    });

    return () => {
      clearTimeout(first);
      clearInterval(every);
      line.stop();
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [eventId, manage, read, keep]);

  return { seen: manage ? seen : ({ kind: 'refused' } as const), readAgain: read, keep };
}
