import {
  ApiError,
  type KeptServiceTap,
  answeredTaps,
  type FloorTapStep,
  goneAfter,
  createKeptSender,
  keepServiceTap,
  keptServiceTap,
  realtimeTopic,
  sendServiceTaps,
  sentAfterRead,
} from '@soirely/api-client';
import {
  type FloorRead,
  type Freshness,
  type GuestRequestRead,
  type KeptTap,
  type ServicePhase,
  type TapExpected,
  type TapRefusal,
  SERVICE_SILENCE_MS,
  createServiceFreshness,
  declineAttempt,
  takeAttempt,
  tapNow,
  withAnsweredTaps,
  withKeptTaps,
} from '@soirely/domain';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../api.ts';
import { restoreSession } from '../../session.ts';
import { storedServiceTaps } from '../app/events/serviceTaps.ts';
import { useHubTopics } from '../app/events/useHubTopics.ts';

export type RequestTaken = 'taken' | 'notTaken' | 'takeClosed' | 'offline' | 'failed';

export type RequestClosing =
  'closed' | 'notClosed' | 'stage' | 'flag' | 'refused' | 'blank' | 'offline' | 'failed';

const PLATE_REFUSALS: Readonly<Record<string, RequestClosing>> = {
  plate_stage_invalid: 'stage',
  dish_not_for_guest: 'flag',
};

export type FloorSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; floor: FloorRead };

/** Floor's read, followed live from sc-4005's topic, with sc-4028's freshness and kept taps; the names it reads stay in memory. */
export function useFloor(eventId: string) {
  const [seen, setSeen] = useState<FloorSeen>({ kind: 'loading' });
  const [freshness, setFreshness] = useState<Freshness>({
    state: 'noConnection',
    asOf: null,
    waiting: 0,
  });
  const [kept, setKept] = useState<KeptServiceTap[]>([]);
  const [answered, setAnswered] = useState<KeptServiceTap[]>([]);
  const answers = useMemo(() => answeredTaps(setAnswered), []);
  const [notSent, setNotSent] = useState<TapRefusal[]>([]);
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  const store = useMemo(() => storedServiceTaps(eventId), [eventId]);
  const keptSender = useMemo(() => createKeptSender(), []);
  const readFloor = useMemo(
    () =>
      sentAfterRead(async () => {
        await restoreSession();

        return answers.read(() => api.serviceFloor(eventId));
      }, keptSender.send),
    [answers, eventId, keptSender],
  );
  const read = useCallback(async (): Promise<ServicePhase> => {
    try {
      const floor = await readFloor();
      setSeen({ kind: 'shown', floor });

      return floor.courses[0]?.phase ?? 'on';
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
      throw error;
    }
  }, [readFloor]);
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

  // A first read with no answer says so after sc-4028's silence; one answering later still shows the room (sc-123011).
  useEffect(() => {
    if (seen.kind !== 'loading') return;
    const timer = setTimeout(
      () => setSeen((was) => (was.kind === 'loading' ? { kind: 'failed' } : was)),
      SERVICE_SILENCE_MS,
    );

    return () => clearTimeout(timer);
  }, [seen.kind]);

  const retry = useCallback(() => {
    setSeen((was) => (was.kind === 'failed' ? { kind: 'loading' } : was));
    readAgain();
  }, [readAgain]);

  const send = useCallback(async () => {
    const sent = await sendServiceTaps(store, (tap) => api.sendServiceTap(tap), {
      freshness: fresh,
    });
    setKept(sent.left);
    answers.answered(sent.accepted);
    fresh.waiting(sent.left.length);
    if (sent.refused.length > 0)
      setNotSent((was) => [...was, ...sent.refused.flatMap((one) => one.lines)]);
    if (sent.refused.length + sent.dropped.length > 0) setUnsaved((was) => goneAfter(was, sent));
    if (sent.refetch) readAgain();
  }, [answers, fresh, readAgain, store]);

  useEffect(() => {
    keptSender.use(send);
    const off = fresh.subscribe(setFreshness);
    const dropped = () => fresh.deviceOffline();
    const back = () => {
      fresh.deviceOnline();
      void keptSender.send();
    };
    fresh.start();
    void store.load().then((taps) => {
      setKept(taps);
      fresh.waiting(taps.length);
    });
    window.addEventListener('offline', dropped);
    window.addEventListener('online', back);

    return () => {
      window.removeEventListener('offline', dropped);
      window.removeEventListener('online', back);
      off();
      fresh.stop();
    };
  }, [fresh, keptSender, readAgain, send, store]);

  useHubTopics(
    [realtimeTopic('EventService', eventId)],
    () => api.serviceSubscription(eventId),
    (data) => {
      void keptSender.send();
      if ((data as { type?: string } | null)?.type === 'heartbeat') {
        fresh.message('heartbeat');
        return;
      }
      fresh.message('data');
      // ponytail: reads Floor again on each patch, as the app does; apply sc-4005's patches if a busy room makes this too many reads.
      readAgain();
    },
    () => {
      readAgain();
      void keptSender.send();
    },
  );

  /** The kept tap's key, or null when it was not made. */
  const tap = useCallback(
    async (step: FloorTapStep, expected: TapExpected): Promise<string | null> => {
      const now = tapNow(step.kind as KeptTap, fresh.state());
      if (typeof now === 'object') return null;
      const made = keptServiceTap(eventId, step, expected, crypto.randomUUID());
      const taps = await keepServiceTap(store, made);
      setKept(taps);
      fresh.waiting(taps.length);
      if (now === 'send') await keptSender.send();

      return made.key;
    },
    [eventId, fresh, keptSender, store],
  );

  const wroteRequests = useCallback(
    (requests: GuestRequestRead[]) => {
      setSeen((was) =>
        was.kind === 'shown' ? { ...was, floor: { ...was.floor, requests } } : was,
      );
      readAgain();
    },
    [readAgain],
  );

  const takeRequest = useCallback(
    async (id: string): Promise<RequestTaken> => {
      if (takeAttempt(fresh.state()) === 'offline') return 'offline';
      try {
        wroteRequests(await api.takeServiceRequest(eventId, id));

        return 'taken';
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          readAgain();

          return error.code === 'request_already_closed' ? 'takeClosed' : 'notTaken';
        }

        return 'failed';
      }
    },
    [eventId, fresh, readAgain, wroteRequests],
  );

  const closeRequest = useCallback(
    async (send: () => Promise<GuestRequestRead[]>): Promise<RequestClosing> => {
      try {
        wroteRequests(await send());

        return 'closed';
      } catch (error) {
        if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
          readAgain();
          if (error.status === 403) return 'refused';

          return PLATE_REFUSALS[error.code] ?? 'notClosed';
        }

        return 'failed';
      }
    },
    [readAgain, wroteRequests],
  );

  const finishRequest = useCallback(
    async (id: string): Promise<RequestClosing> =>
      takeAttempt(fresh.state()) === 'offline'
        ? 'offline'
        : closeRequest(() => api.finishServiceRequest(eventId, id)),
    [closeRequest, eventId, fresh],
  );

  const declineRequest = useCallback(
    async (id: string, reason: string): Promise<RequestClosing> => {
      const attempt = declineAttempt(reason, fresh.state());
      if (attempt !== 'send') return attempt;

      return closeRequest(() => api.declineServiceRequest(eventId, id, reason.trim()));
    },
    [closeRequest, eventId, fresh],
  );

  const shown = useMemo<FloorSeen>(
    () =>
      seen.kind === 'shown'
        ? { ...seen, floor: withKeptTaps(withAnsweredTaps(seen.floor, answered), kept) }
        : seen,
    [seen, answered, kept],
  );

  return {
    seen: shown,
    freshness,
    kept,
    notSent,
    unsaved,
    dismissNotSent: () => setNotSent([]),
    tap,
    takeRequest,
    finishRequest,
    declineRequest,
    retry,
  };
}
