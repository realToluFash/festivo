import { ApiError, asServiceRoom, realtimeTopic } from '@soirely/api-client';
import {
  type Freshness,
  type ServicePhase,
  type ServiceRoom,
  SERVICE_PHASES,
  createServiceFreshness,
} from '@soirely/domain';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';

/** Heartbeats come from their own worker, so only a read says the API is down (sc-34107). */
const REREAD_MS = 30_000;

export type RoomSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; room: ServiceRoom };

/** Service's room (sc-4009), read once and then followed whole from the service topic, with sc-4028's freshness; `happening` is the event's Happening now or Paused, which Start service needs. */
export function useServiceRoom(eventId: string) {
  const [seen, setSeen] = useState<RoomSeen>({ kind: 'loading' });
  const [happening, setHappening] = useState(false);
  const [freshness, setFreshness] = useState<Freshness>({
    state: 'noConnection',
    asOf: null,
    waiting: 0,
  });
  const read = useCallback(
    async (signal?: AbortSignal): Promise<ServicePhase> => {
      void api
        .event(eventId)
        .then((event) => setHappening(event.phase === 'happening_now' || event.phase === 'paused'))
        .catch(() => undefined);
      try {
        const room = await api.serviceRoom(eventId, { signal });
        setSeen({ kind: 'shown', room });

        return room.phase;
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
        else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
        throw error;
      }
    },
    [eventId],
  );
  const fresh = useMemo(() => createServiceFreshness({ read }), [read]);
  const readAgain = useCallback(
    () =>
      void read().then(
        (phase) => fresh.read(phase),
        (error: unknown) => {
          if (!(error instanceof ApiError && error.status < 500)) fresh.readFailed();
        },
      ),
    [fresh, read],
  );

  useEffect(() => {
    const off = fresh.subscribe(setFreshness);
    fresh.start();
    const line = followTopic(realtimeTopic('EventService', eventId), {
      subscribe: (signal) => api.serviceSubscription(eventId, { signal }),
      onGap: readAgain,
      onDrop: () => fresh.streamDropped(),
      onData: (data) => {
        const message = parse(data);

        if (message?.type === 'heartbeat') {
          fresh.message('heartbeat');
          return;
        }
        if (message?.type === 'room') {
          const room = asServiceRoom(message.room);
          if (room == null) {
            readAgain();
            return;
          }
          fresh.message('data');
          setSeen({ kind: 'shown', room });
          return;
        }
        if (message?.type === 'phase') {
          fresh.message(
            'phase',
            SERVICE_PHASES.find((one) => one === message.phase),
          );
          readAgain();
          return;
        }
        fresh.message('data');
      },
    });
    const unsilent = fresh.whenSilent(line.reconnect);
    const every = setInterval(readAgain, REREAD_MS);

    return () => {
      clearInterval(every);
      off();
      unsilent();
      line.stop();
      fresh.stop();
    };
  }, [eventId, fresh, readAgain]);

  const answered = useCallback((room: ServiceRoom) => setSeen({ kind: 'shown', room }), []);

  return { seen, freshness, happening, answered, retry: readAgain };
}

function parse(data: string | null): { type?: string; room?: unknown; phase?: string } | null {
  if (data == null) return null;
  try {
    return JSON.parse(data) as { type?: string; room?: unknown; phase?: string };
  } catch {
    return null;
  }
}
