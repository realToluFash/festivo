import { ApiError, type CheckIn, realtimeTopic } from '@soirely/api-client';
import { NO_ANSWER_MS, answeredWithin, connection } from '@soirely/domain';

import { api } from '../api.ts';
import { followReadingAgain } from '../followTopic.ts';
import { NoAnswerInTime, answerWithin } from './answerWithin.ts';
import { passesLater } from './doorScan.ts';

export const DOOR_POLL_MS = 5_000;
const DOOR_REFRESH_MS = 4_500;
const DOOR_RETRY_MS = 3_000;
const SCAN_WAIT_MS = 2_000;

type DoorRead = CheckIn | null | undefined;
type DoorAfterWrite = 'open' | 'closed' | 'unchecked';
const openDoors = new Map<string, Set<(error: ApiError) => void>>();

export function doorAccessRefused(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

export function doorSignInRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

function queueDoorReads(): (load: () => Promise<DoorRead>) => Promise<DoorRead> {
  let reading: Promise<DoorRead> | undefined;
  let queued: Promise<DoorRead> | undefined;

  return (load) => {
    const start = () => {
      reading = load().finally(() => {
        reading = undefined;
      });
      return reading;
    };
    if (queued != null) return queued;
    if (reading == null) return start();
    const next = () => {
      queued = undefined;
      return start();
    };
    queued = reading.then(next, next);
    return queued;
  };
}

export function followDoor(
  eventId: string,
  {
    hasList,
    shown,
    failed,
  }: {
    hasList: () => boolean;
    shown: (checkIn: CheckIn) => void;
    failed: (error: unknown) => null | undefined;
  },
) {
  const queue = queueDoorReads();
  let active: AbortController | undefined;
  let stopped = false;
  let refreshTimedOut = false;
  let verifyNextRead = false;
  let retry: { rateLimited: boolean; finished: Promise<DoorRead>; cancel: () => void } | undefined;

  function scheduleRetry(rateLimited: boolean) {
    let cancel!: () => void;
    const finished = new Promise<DoorRead>((resolve) => {
      const timer = setTimeout(
        () => {
          retry = undefined;
          resolve(read());
        },
        rateLimited ? DOOR_POLL_MS : DOOR_RETRY_MS,
      );
      cancel = () => {
        clearTimeout(timer);
        resolve(null);
      };
    });
    retry = { rateLimited, finished, cancel };
  }

  const refresh = async (): Promise<DoorRead> => {
    if (stopped) return null;
    const verifyWrite = verifyNextRead;
    verifyNextRead = false;
    if (retry?.rateLimited || (retry != null && !verifyWrite)) return undefined;
    retry?.cancel();
    retry = undefined;
    const request = new AbortController();
    active = request;
    try {
      const checkIn = await answerWithin(
        hasList() && !refreshTimedOut ? DOOR_REFRESH_MS : NO_ANSWER_MS,
        (signal) => api.checkIn(eventId, signal),
        { signal: request.signal },
      );
      if (request.signal.aborted) return stopped ? null : undefined;
      refreshTimedOut = false;
      shown(checkIn);
      return checkIn;
    } catch (error) {
      if (request.signal.aborted) return stopped ? null : undefined;
      if (error instanceof ApiError && (doorAccessRefused(error) || doorSignInRequired(error))) {
        for (const close of openDoors.get(eventId) ?? []) close(error);
        return null;
      }
      const rateLimited = error instanceof ApiError && error.status === 429;
      if (rateLimited || (hasList() && passesLater(error))) {
        refreshTimedOut ||= error instanceof NoAnswerInTime;
        scheduleRetry(rateLimited);
      } else {
        refreshTimedOut = false;
      }
      return failed(error);
    } finally {
      active = undefined;
    }
  };
  const read = () => queue(refresh);
  const afterFailedWrite = async (error: unknown): Promise<DoorAfterWrite> => {
    if (stopped || doorSignInRequired(error)) return 'closed';
    if (!doorAccessRefused(error)) return 'open';
    verifyNextRead = true;
    let list = await read();
    while (retry?.rateLimited) list = await retry.finished;
    if (stopped) return 'closed';
    return list == null ? 'unchecked' : 'open';
  };
  const stopFollowing = followReadingAgain(
    realtimeTopic('EventCheckIn', eventId),
    () => api.checkInSubscription(eventId),
    () => void read(),
    DOOR_POLL_MS,
  );
  const unsubscribe = connection.subscribe((change) => {
    if (change !== 'deviceBack') return;
    active?.abort();
    void read();
  });
  const doors = openDoors.get(eventId) ?? new Set<(error: ApiError) => void>();
  openDoors.set(eventId, doors);
  doors.add(close);

  function close(error: ApiError) {
    stop();
    failed(error);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    doors.delete(close);
    if (doors.size === 0) openDoors.delete(eventId);
    active?.abort();
    retry?.cancel();
    retry = undefined;
    unsubscribe();
    stopFollowing();
  }

  return { afterFailedWrite, read, stop };
}

export async function listForScan(
  kept: () => CheckIn | null,
  offline: boolean,
  read: () => Promise<DoorRead>,
): Promise<CheckIn | null> {
  if (offline) return kept();
  const fresh = await answeredWithin(
    read(),
    () => new Error('The scan could not refresh the door list in time.'),
    SCAN_WAIT_MS,
  ).catch(() => undefined);

  return fresh === undefined ? kept() : fresh;
}
