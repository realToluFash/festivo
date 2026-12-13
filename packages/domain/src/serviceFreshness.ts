import { NO_ANSWER_MS, type Timers, answeredWithin, globalTimers } from './connection.ts';

/** How fresh what a service device holds is (sc-4028). Every service view reads this one rule, and none has its own. */

export const SERVICE_HEARTBEAT_MS = 10_000;

export const SERVICE_SILENCE_MS = NO_ANSWER_MS;

/** While service is off, the read is fetched this often instead: the backoff's longest wait, so there is one. */
export const SERVICE_OFF_READ_MS = 30_000;

export const SERVICE_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;

export const SERVICE_PHASES = ['notStarted', 'on', 'ended'] as const;

export type ServicePhase = (typeof SERVICE_PHASES)[number];

export function refetchDelay(attempt: number): number {
  return SERVICE_BACKOFF_MS[Math.min(attempt, SERVICE_BACKOFF_MS.length - 1)]!;
}

export type Freshness =
  | { state: 'connected'; asOf: Date }
  | { state: 'noConnection'; asOf: Date | null; waiting: number }
  | { state: 'notStarted' };

export const FRESHNESS_KEYS = {
  connected: 'service.fresh.connected',
  noConnection: 'service.fresh.noConnection',
  noConnectionWaiting: 'service.fresh.noConnectionWaiting',
  notStarted: 'service.fresh.notStarted',
} as const;

/** The catalogue key a strip shows, and its slots: {{time}} in the locale's hour and minute, and {{count}} for the plural family. */
export function freshnessKey(freshness: Freshness): string {
  if (freshness.state === 'connected') return FRESHNESS_KEYS.connected;
  if (freshness.state === 'notStarted') return FRESHNESS_KEYS.notStarted;

  return freshness.waiting > 0 ? FRESHNESS_KEYS.noConnectionWaiting : FRESHNESS_KEYS.noConnection;
}

export type ShownFreshness =
  | { state: 'connected'; asOf: Date }
  | { state: 'noConnection'; asOf: Date; waiting: number }
  | { state: 'notStarted' };

/** Whether a view draws its strip: not before it holds a read, when there is no time to say it is as of (sc-115070). */
export function showsStrip(freshness: Freshness): freshness is ShownFreshness {
  return freshness.state !== 'noConnection' || freshness.asOf != null;
}

export interface ServiceFreshnessDeps {
  /** sc-4005's read for the view, answering the service's phase; a rejection is a read that failed, and so is one unanswered for 20 seconds, which the signal aborts. */
  read: (signal?: AbortSignal) => Promise<ServicePhase>;
  now?: () => Date;
  timers?: Timers;
}

export interface ServiceFreshness {
  /** Starts with the phase the view's first read answered, or none, which reads at once. */
  start(phase?: ServicePhase | null): void;
  /** Any message on the service topic; a `phase` message carries the phase it changed to, and turns the switch on or off at once. */
  message(kind: 'heartbeat' | 'data' | 'phase', phase?: ServicePhase): void;
  read(phase: ServicePhase): void;
  /** A view's own read went unanswered or failed on the server's side: No connection while service is on, until a read or a send answers. */
  readFailed(): void;
  /** The device says it has no network: only deviceOnline undoes it, since a stream the browser keeps open past that proves nothing. */
  deviceOffline(): void;
  deviceOnline(): void;
  /** The topic's stream dropped: the next message undoes it, as the line back (qa's #116899). */
  streamDropped(): void;
  /** A kept tap's send has gone out: unanswered for 20 seconds, it turns the strip as a send with no answer does (sc-106642). */
  sending(): void;
  /** A kept tap's send came back: answered is false for no answer, a 5xx or a 401, which a heartbeat does not undo; only a send or a read answered does. */
  sent(answered: boolean): void;
  waiting(count: number): void;
  state(): Freshness;
  subscribe(listener: (freshness: Freshness) => void): () => void;
  /** Told when service is on and nothing came for 20 seconds: a line cut on the way can die without an error, so the view opens it again (sc-106642). */
  whenSilent(listener: () => void): () => void;
  stop(): void;
}

export function createServiceFreshness(deps: ServiceFreshnessDeps): ServiceFreshness {
  const now = deps.now ?? (() => new Date());
  const timers = deps.timers ?? globalTimers;
  const listeners = new Set<(freshness: Freshness) => void>();
  const silent = new Set<() => void>();

  let phase: ServicePhase | null = null;
  let known: Date | null = null;
  let heard = false;
  let opening = true;
  let offline = false;
  let dropped = false;
  let unread = false;
  let lastReadFailed = false;
  let kept = 0;
  let silence: unknown = null;
  let refetch: unknown = null;
  let attempt = 0;
  let running = false;
  let reading = false;
  let unanswered = false;
  let sendOut: unknown = null;

  const current = (): Freshness => {
    const noConnection = { state: 'noConnection' as const, asOf: known, waiting: kept };

    if (offline || dropped || (unanswered && kept > 0)) return noConnection;
    if (phase === 'on')
      return heard && !unread ? { state: 'connected', asOf: known ?? now() } : noConnection;
    if (lastReadFailed || phase === null) return noConnection;
    if (phase === 'notStarted') return { state: 'notStarted' };

    return { state: 'connected', asOf: known ?? now() };
  };

  let shown = JSON.stringify(current());
  const tell = () => {
    const next = current();
    const said = JSON.stringify(next);

    if (said === shown) return;
    shown = said;
    for (const listener of [...listeners]) listener(next);
  };

  const learnt = () => {
    known = now();
  };

  /** A view's first read that succeeds is heard as a message would be, and only that one: a view coming back still waits for a message (sc-115070). */
  const opened = (answered: ServicePhase) => {
    if (!opening) return;
    opening = false;
    if (answered === 'on' && !offline && !dropped) heard = true;
  };

  const clearSilence = () => {
    if (silence != null) timers.clear(silence);
    silence = null;
  };

  const clearSendOut = () => {
    if (sendOut != null) timers.clear(sendOut);
    sendOut = null;
  };

  const clearRefetch = () => {
    if (refetch != null) timers.clear(refetch);
    refetch = null;
  };

  const listen = () => {
    clearSilence();
    if (!running || phase !== 'on') return;
    silence = timers.set(() => {
      silence = null;
      heard = false;
      attempt = 0;
      tell();
      schedule(refetchDelay(attempt));
      for (const listener of [...silent]) listener();
    }, SERVICE_SILENCE_MS);
  };

  const schedule = (ms: number) => {
    clearRefetch();
    if (!running) return;
    refetch = timers.set(() => {
      refetch = null;
      void readNow();
    }, ms);
  };

  const enter = (next: ServicePhase) => {
    const was = phase;
    phase = next;

    if (next === 'on') {
      if (was !== 'on') {
        clearRefetch();
        listen();
      }

      return;
    }

    clearSilence();
    heard = false;
    if (refetch == null) schedule(SERVICE_OFF_READ_MS);
  };

  const readNow = async () => {
    if (reading) return;
    reading = true;

    try {
      const answered = await answeredWithin(
        (signal) => deps.read(signal),
        () => new Error('The service read went unanswered.'),
        NO_ANSWER_MS,
        timers,
      );

      if (!running) return;
      lastReadFailed = false;
      unread = false;
      unanswered = false;
      learnt();
      opened(answered);
      attempt = 0;
      clearRefetch();
      enter(answered);
      if (answered === 'on') listen();
      else schedule(SERVICE_OFF_READ_MS);
    } catch {
      if (!running) return;
      lastReadFailed = true;
      if (phase === 'on') {
        attempt += 1;
        schedule(refetchDelay(attempt));
      } else {
        schedule(SERVICE_OFF_READ_MS);
      }
    } finally {
      reading = false;
      tell();
    }
  };

  return {
    start(first = null) {
      running = true;

      if (first == null) {
        void readNow();

        return;
      }

      learnt();
      opened(first);
      enter(first);
      tell();
    },
    message(kind, next) {
      if (!running) return;
      heard = true;
      dropped = false;
      opening = false;
      lastReadFailed = false;
      // The heartbeat has its own worker, so it says nothing of whether the API answers (sc-34107).
      if (kind !== 'heartbeat') unread = false;
      if (!unread) learnt();
      attempt = 0;
      if (!unread) clearRefetch();
      if (kind === 'phase' && next != null) enter(next);
      else if (kind === 'heartbeat' && phase !== 'on') enter('on');
      if (phase === 'on') listen();
      else schedule(SERVICE_OFF_READ_MS);
      if (unread && refetch == null) schedule(refetchDelay(attempt));
      tell();
    },
    read(answered) {
      if (!running) return;
      lastReadFailed = false;
      unread = false;
      unanswered = false;
      learnt();
      opened(answered);
      enter(answered);
      tell();
    },
    readFailed() {
      if (!running) return;
      unread = true;
      if (phase === 'on' && refetch == null) {
        attempt += 1;
        schedule(refetchDelay(attempt));
      }
      tell();
    },
    deviceOffline() {
      offline = true;
      heard = false;
      opening = false;
      tell();
    },
    streamDropped() {
      dropped = true;
      heard = false;
      opening = false;
      tell();
    },
    deviceOnline() {
      if (!offline) return;
      offline = false;
      attempt = 0;
      tell();
      void readNow();
    },
    sending() {
      if (!running || sendOut != null) return;
      sendOut = timers.set(() => {
        sendOut = null;
        unanswered = true;
        tell();
      }, SERVICE_SILENCE_MS);
    },
    sent(answered) {
      clearSendOut();
      if (!running) return;
      unanswered = !answered;
      if (answered) unread = false;
      tell();
    },
    waiting(count) {
      kept = count;
      tell();
    },
    state: current,
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    whenSilent(listener) {
      silent.add(listener);

      return () => silent.delete(listener);
    },
    stop() {
      running = false;
      clearSilence();
      clearRefetch();
      clearSendOut();
    },
  };
}
