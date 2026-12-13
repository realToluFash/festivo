import { ApiError, asServiceRoom, realtimeTopic } from '@soirely/api-client';
import {
  type Freshness,
  type ServicePhase,
  type ServiceRoom,
  SERVICE_PHASES,
  createServiceFreshness,
} from '@soirely/domain';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../../api.ts';
import { useHubTopics } from './useHubTopics.ts';

export type RoomSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; room: ServiceRoom };

/** Service's room (sc-4009), read once and then followed whole from the service topic, with sc-4028's freshness. */
export function useServiceRoom(eventId: string) {
  const [seen, setSeen] = useState<RoomSeen>({ kind: 'loading' });
  const [freshness, setFreshness] = useState<Freshness>({
    state: 'noConnection',
    asOf: null,
    waiting: 0,
  });
  const read = useCallback(async (): Promise<ServicePhase> => {
    try {
      const room = await api.serviceRoom(eventId);
      setSeen({ kind: 'shown', room });

      return room.phase;
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
      throw error;
    }
  }, [eventId]);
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
    const dropped = () => fresh.deviceOffline();
    const back = () => {
      fresh.deviceOnline();
      readAgain();
    };
    fresh.start();
    window.addEventListener('offline', dropped);
    window.addEventListener('online', back);

    return () => {
      window.removeEventListener('offline', dropped);
      window.removeEventListener('online', back);
      off();
      fresh.stop();
    };
  }, [fresh, readAgain]);

  useHubTopics(
    [realtimeTopic('EventService', eventId)],
    () => api.serviceSubscription(eventId),
    (data) => {
      const message = data as { type?: string; room?: unknown; phase?: string } | null;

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
        const phase = SERVICE_PHASES.find((one) => one === message.phase);
        fresh.message('phase', phase);
        readAgain();
        return;
      }
      fresh.message('data');
    },
    readAgain,
  );

  const answered = useCallback((room: ServiceRoom) => setSeen({ kind: 'shown', room }), []);

  return { seen, freshness, answered, retry: readAgain };
}
