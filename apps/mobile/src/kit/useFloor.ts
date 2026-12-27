import {
  ApiError,
  type KeptServiceTap,
  type FloorTapStep,
  type ServiceTapStep,
  type ServiceTapsSent,
  answeredTaps,
  goneAfter,
  createKeptSender,
  hearServiceTaps,
  keepServiceTap,
  keptServiceTap,
  realtimeTopic,
  sendServiceTaps,
  sentAfterRead,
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
  connection,
  createServiceFreshness,
  addAttempt,
  declineAttempt,
  takeAttempt,
  tapNow,
  withAnsweredTaps,
  withKeptTaps,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import { type RequestClosing, closeRequest } from './closeRequest.ts';
import { type RequestTaking, takeRequest as takeRequestWithin } from './takeRequest.ts';
import { type PlatesRead, readPlates } from './plateDishes.ts';
import { type QuickWords, readQuickWords } from './quickWords.ts';
import { followTopic } from '../followTopic.ts';
import { type FloorSeen, floorSeenOrder } from './floorReadOrder.ts';
import { serviceMessage } from './queueBoard.ts';
import { sendKeptOnReturn, sendingKeptOnTopic } from './keptSender.ts';
import {
  connectedNextTaps,
  givenTrayOwner,
  replayRefusals,
  storedServiceTaps,
} from './serviceTaps.ts';

export type { FloorSeen } from './floorReadOrder.ts';

export type RequestAdded =
  | { kind: 'added' }
  | { kind: 'missing'; fields: RequestField[] }
  | { kind: 'offline' }
  | { kind: 'failed' };

export type RequestTaken = 'offline' | RequestTaking;

export type { RequestClosing };

/** Floor's read, followed live from sc-4005's topic, with sc-4028's freshness and kept taps. */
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
  const reads = useMemo(() => floorSeenOrder(setSeen), []);
  const keptSender = useMemo(() => createKeptSender(), []);
  const readFloor = useMemo(
    () =>
      sentAfterRead(
        (signal) => answers.read(() => reads.read(() => api.serviceFloor(eventId, { signal }))),
        keptSender.send,
      ),
    [answers, eventId, keptSender, reads],
  );
  const read = useCallback(
    async (signal?: AbortSignal): Promise<ServicePhase> => {
      try {
        const floor = await readFloor(signal);

        return floor.courses[0]?.phase ?? 'on';
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
        else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
        throw error;
      }
    },
    [readFloor],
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

  const send = useCallback(async () => {
    await sendServiceTaps(store, (tap) => api.sendServiceTap(tap), { freshness: fresh });
  }, [fresh, store]);

  const heard = useCallback(
    (sent: ServiceTapsSent) => {
      setKept(sent.left);
      answers.answered(sent.accepted);
      fresh.waiting(sent.left.length);
      for (const tap of sent.left) connectedNextTaps.delete(tap);
      const lines = replayRefusals(sent.refused);
      if (lines.length > 0) setNotSent((was) => [...was, ...lines]);
      if (sent.refused.length + sent.dropped.length > 0) setUnsaved((was) => goneAfter(was, sent));
      if (sent.refetch) readAgain();
    },
    [answers, fresh, readAgain],
  );

  useEffect(() => {
    keptSender.use(send);
    const unheard = hearServiceTaps(store, heard);
    const off = fresh.subscribe(setFreshness);
    fresh.start();
    void store.load().then((taps) => {
      setKept(taps);
      fresh.waiting(taps.length);
    });
    const stopReturn = sendKeptOnReturn(keptSender.send, AppState, connection);
    const line = followTopic(
      realtimeTopic('EventService', eventId),
      sendingKeptOnTopic(
        {
          subscribe: (signal) => api.serviceSubscription(eventId, { signal }),
          onGap: readAgain,
          onDrop: () => fresh.streamDropped(),
          onData: (data) => {
            const message = serviceMessage(data);
            if (message.kind === 'heartbeat') {
              fresh.message('heartbeat');
              return;
            }
            fresh.message('data');
            if (message.kind === 'queue') {
              reads.queue(message.queue);
              return;
            }
            // ponytail: reads Floor again on each patch rather than applying it; apply sc-4005's patches if a busy room makes this too many reads.
            readAgain();
          },
        },
        keptSender.send,
      ),
    );

    const unsilent = fresh.whenSilent(line.reconnect);

    return () => {
      unheard();
      off();
      unsilent();
      stopReturn();
      line.stop();
      fresh.stop();
    };
  }, [eventId, fresh, heard, keptSender, readAgain, reads, send, store]);

  const tap = useCallback(
    async (
      step: FloorTapStep | ServiceTapStep,
      expected: TapExpected,
      {
        replaceNotOn = false,
        onTrayRefused,
      }: {
        replaceNotOn?: boolean;
        onTrayRefused?: (owner: string, immediate: boolean) => void;
      } = {},
    ) => {
      const now = tapNow(step.kind as KeptTap, fresh.state());
      if (typeof now === 'object') return null;
      const made = keptServiceTap(eventId, step, expected, randomUUID());

      let refused = false;
      const unheard = hearServiceTaps(store, (sent) => {
        const answer = sent.refused.find((one) => one.tap.key === made.key);
        if (answer != null) {
          refused = true;
          const owner = givenTrayOwner(answer);
          if (owner != null) onTrayRefused?.(owner, connectedNextTaps.has(answer.tap));
        } else if (sent.dropped.some((one) => one.key === made.key)) {
          refused = true;
        }
      });

      try {
        const taps = await keepServiceTap(store, made, {
          replaceNotOn: now === 'keep' && replaceNotOn,
        });
        if (now === 'send' && 'trayId' in step && onTrayRefused != null && taps.length === 1)
          connectedNextTaps.add(made);
        setKept(taps);
        fresh.waiting(taps.length);
        if (now === 'send') await keptSender.send();

        return refused
          ? null
          : { key: made.key, replacedNotOn: taps.at(-1)?.replacedNotOn === true };
      } finally {
        unheard();
        connectedNextTaps.delete(made);
      }
    },
    [eventId, fresh, keptSender, store],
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

      return takeRequestWithin((signal) => api.takeServiceRequest(eventId, id, { signal }), {
        keep: setRequests,
        read,
      });
    },
    [eventId, fresh, read, setRequests],
  );

  const close = useCallback(
    async (send: (signal: AbortSignal) => Promise<GuestRequestRead[]>) =>
      closeRequest(send, { keep: setRequests, read }),
    [read, setRequests],
  );

  const finishRequest = useCallback(
    async (id: string): Promise<RequestClosing> =>
      takeAttempt(fresh.state()) === 'offline'
        ? 'offline'
        : close((signal) => api.finishServiceRequest(eventId, id, { signal })),
    [close, eventId, fresh],
  );

  const declineRequest = useCallback(
    async (id: string, reason: string): Promise<RequestClosing> => {
      const attempt = declineAttempt(reason, fresh.state());
      if (attempt !== 'send') return attempt;

      return close((signal) => api.declineServiceRequest(eventId, id, reason.trim(), { signal }));
    },
    [close, eventId, fresh],
  );

  const plateOptions = useCallback(
    async (table: string): Promise<PlatesRead> =>
      readPlates(
        { eventId, table },
        () => api.servicePlateOptions(eventId, table),
        () => fresh.state(),
      ),
    [eventId, fresh],
  );

  const quickWords = useCallback(
    async (): Promise<QuickWords> =>
      readQuickWords(
        () => api.serviceQuickWords(eventId),
        () => fresh.state(),
      ),
    [eventId, fresh],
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
    addRequest,
    quickWords,
    takeRequest,
    finishRequest,
    declineRequest,
    plateOptions,
    retry: readAgain,
  };
}
