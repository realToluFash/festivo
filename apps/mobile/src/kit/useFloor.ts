import {
  ApiError,
  type KeptServiceTap,
  type FloorTapStep,
  keepServiceTap,
  keptServiceTap,
  sendServiceTaps,
  realtimeTopic,
} from '@soirely/api-client';
import {
  type Freshness,
  type GuestRequestRead,
  type RequestField,
  type RequestForm,
  type KeptTap,
  type ServicePhase,
  type TapExpected,
  type TapRefusal,
  createServiceFreshness,
  addAttempt,
  declineAttempt,
  takeAttempt,
  tapNow,
  withKeptTaps,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../api.ts';
import { answerWithin } from './answerWithin.ts';
import type { PlatesRead } from './plateDishes.ts';
import { followTopic } from '../followTopic.ts';
import { type FloorSeen, floorSeenOrder } from './floorReadOrder.ts';
import { storedServiceTaps } from './serviceTaps.ts';

export type { FloorSeen } from './floorReadOrder.ts';

export type RequestAdded =
  | { kind: 'added' }
  | { kind: 'missing'; fields: RequestField[] }
  | { kind: 'offline' }
  | { kind: 'failed' };

export type RequestTaken = 'taken' | 'notTaken' | 'offline' | 'failed';

export type RequestClosing =
  'closed' | 'notClosed' | 'stage' | 'flag' | 'refused' | 'blank' | 'offline' | 'failed';

/** How long Done or Decline request waits before the card says the request was not closed. */
const CLOSE_WAIT_MS = 10_000;

const PLATE_REFUSALS: Readonly<Record<string, RequestClosing>> = {
  plate_stage_invalid: 'stage',
  dish_not_for_guest: 'flag',
};

/** Floor's read, followed live from sc-4005's topic, with sc-4028's freshness and kept taps. */
export function useFloor(eventId: string) {
  const [seen, setSeen] = useState<FloorSeen>({ kind: 'loading' });
  const [freshness, setFreshness] = useState<Freshness>({
    state: 'noConnection',
    asOf: null,
    waiting: 0,
  });
  const [kept, setKept] = useState<KeptServiceTap[]>([]);
  const [notSent, setNotSent] = useState<TapRefusal[]>([]);
  const store = useMemo(() => storedServiceTaps(eventId), [eventId]);
  const reads = useMemo(() => floorSeenOrder(setSeen), []);
  const read = useCallback(async (): Promise<ServicePhase> => {
    try {
      const floor = await reads.read(() => api.serviceFloor(eventId));

      return floor.courses[0]?.phase ?? 'on';
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
      throw error;
    }
  }, [eventId, reads]);

  const fresh = useMemo(() => createServiceFreshness({ read }), [read]);

  const flush = useCallback(async () => {
    const sent = await sendServiceTaps(store, (tap) => api.sendServiceTap(tap));
    setKept(sent.left);
    fresh.waiting(sent.left.length);
    if (sent.refused.length > 0)
      setNotSent((was) => [...was, ...sent.refused.flatMap((one) => one.lines)]);
    if (sent.refetch) void read().catch(() => undefined);
  }, [fresh, read, store]);

  useEffect(() => {
    const off = fresh.subscribe(setFreshness);
    fresh.start();
    void store.load().then((taps) => {
      setKept(taps);
      fresh.waiting(taps.length);
    });
    const line = followTopic(realtimeTopic('EventService', eventId), {
      subscribe: () => api.serviceSubscription(eventId),
      onGap: () => {
        void read().catch(() => undefined);
        void flush();
      },
      onDrop: () => fresh.deviceOffline(),
      onData: (data) => {
        const message = parse(data);
        if (message?.type === 'heartbeat') {
          fresh.message('heartbeat');
          return;
        }
        fresh.message('data');
        // ponytail: reads Floor again on each patch rather than applying it; apply sc-4005's patches if a busy room makes this too many reads.
        void read().catch(() => undefined);
      },
    });

    return () => {
      off();
      line.stop();
      fresh.stop();
    };
  }, [eventId, flush, fresh, read, store]);

  const tap = useCallback(
    async (step: FloorTapStep, expected: TapExpected): Promise<boolean> => {
      const now = tapNow(step.kind as KeptTap, fresh.state());
      if (typeof now === 'object') return false;
      const taps = await keepServiceTap(
        store,
        keptServiceTap(eventId, step, expected, randomUUID()),
      );
      setKept(taps);
      fresh.waiting(taps.length);
      if (now === 'send') await flush();

      return true;
    },
    [eventId, flush, fresh, store],
  );

  const setRequests = reads.wroteRequests;

  const addRequest = useCallback(
    async (table: string, form: RequestForm): Promise<RequestAdded> => {
      const attempt = addAttempt(form, fresh.state());
      if (attempt.kind !== 'send') return attempt;
      try {
        setRequests(
          await api.addServiceRequest(eventId, {
            table,
            seat: form.seat,
            kind: form.kind,
            words: form.words.trim(),
            ...(form.kind === 'plate' && form.dish != null
              ? { dish: form.dish.dish, variant: form.dish.variant }
              : {}),
          }),
        );

        return { kind: 'added' };
      } catch {
        return { kind: 'failed' };
      }
    },
    [eventId, fresh, setRequests],
  );

  const takeRequest = useCallback(
    async (id: string): Promise<RequestTaken> => {
      if (takeAttempt(fresh.state()) === 'offline') return 'offline';
      try {
        setRequests(await api.takeServiceRequest(eventId, id));

        return 'taken';
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          void read().catch(() => undefined);

          return 'notTaken';
        }

        return 'failed';
      }
    },
    [eventId, fresh, read, setRequests],
  );

  const closeRequest = useCallback(
    async (send: (signal: AbortSignal) => Promise<GuestRequestRead[]>): Promise<RequestClosing> => {
      try {
        setRequests(await answerWithin(CLOSE_WAIT_MS, send));

        return 'closed';
      } catch (error) {
        if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
          void read().catch(() => undefined);
          if (error.status === 403) return 'refused';

          return PLATE_REFUSALS[error.code] ?? 'notClosed';
        }

        void read().catch(() => undefined);

        return 'failed';
      }
    },
    [read, setRequests],
  );

  const finishRequest = useCallback(
    async (id: string): Promise<RequestClosing> =>
      takeAttempt(fresh.state()) === 'offline'
        ? 'offline'
        : closeRequest((signal) => api.finishServiceRequest(eventId, id, { signal })),
    [closeRequest, eventId, fresh],
  );

  const declineRequest = useCallback(
    async (id: string, reason: string): Promise<RequestClosing> => {
      const attempt = declineAttempt(reason, fresh.state());
      if (attempt !== 'send') return attempt;

      return closeRequest((signal) =>
        api.declineServiceRequest(eventId, id, reason.trim(), { signal }),
      );
    },
    [closeRequest, eventId, fresh],
  );

  const plateOptions = useCallback(
    async (table: string): Promise<PlatesRead> => {
      if (takeAttempt(fresh.state()) === 'offline') return 'offline';
      try {
        return await api.servicePlateOptions(eventId, table);
      } catch {
        return 'unread';
      }
    },
    [eventId, fresh],
  );

  const shown = useMemo<FloorSeen>(
    () => (seen.kind === 'shown' ? { ...seen, floor: withKeptTaps(seen.floor, kept) } : seen),
    [seen, kept],
  );

  return {
    seen: shown,
    freshness,
    kept,
    notSent,
    dismissNotSent: () => setNotSent([]),
    tap,
    addRequest,
    takeRequest,
    finishRequest,
    declineRequest,
    plateOptions,
    retry: () => void read().catch(() => undefined),
  };
}

function parse(data: string | null): { type?: string } | null {
  if (data == null) return null;
  try {
    return JSON.parse(data) as { type?: string };
  } catch {
    return null;
  }
}
