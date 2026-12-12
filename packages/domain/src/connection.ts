/** The 20 s after which sc-4028's service strip reads Reconnecting: one state, one number (sc-22586). */
export const NO_ANSWER_MS = 20_000;

/** `deviceBack` is a reason to ask again, never proof of an answer: captive Wi-Fi says it too. */
export type ConnectionChange = 'lost' | 'answered' | 'deviceBack';

/** The parts of a request's init the watcher reads. */
export interface Asked {
  signal?: AbortSignal | null;
  body?: unknown;
}

/** The kinds of network a move between counts as a new one (sc-27750); the browser reports none. */
export type NetworkKind = 'wifi' | 'cellular';

export interface Connection {
  observe(answer: Promise<unknown>, asked?: Asked): void;
  deviceOffline(): void;
  deviceOnline(kind?: NetworkKind | null): void;
  subscribe(listener: (change: ConnectionChange) => void): () => void;
}

export interface Timers {
  set: (run: () => void, ms: number) => unknown;
  clear: (timer: unknown) => void;
}

export const globalTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (timer) => clearTimeout(timer as never),
};

export function createConnection(timers: Timers = globalTimers): Connection {
  const listeners = new Set<(change: ConnectionChange) => void>();
  const tell = (change: ConnectionChange) => {
    for (const listener of [...listeners]) listener(change);
  };
  let deviceIsOffline = false;
  let kindInUse: NetworkKind | null = null;

  return {
    observe(answer, asked) {
      // An upload can take longer than 20 s while Soirely is receiving it: only a request with no body falls silent.
      const silent = asked?.body == null ? timers.set(() => tell('lost'), NO_ANSWER_MS) : null;

      answer.then(
        () => {
          if (silent != null) timers.clear(silent);
          tell('answered');
        },
        () => {
          if (silent != null) timers.clear(silent);
          if (asked?.signal?.aborted !== true) tell('lost');
        },
      );
    },
    deviceOffline() {
      deviceIsOffline = true;
      tell('lost');
    },
    // A device can report itself connected again and again with no change of network: only a return, or a move between Wi-Fi and mobile data, counts.
    deviceOnline(kind = null) {
      const moved = kind != null && kindInUse != null && kind !== kindInUse;
      if (kind != null) kindInUse = kind;
      if (!deviceIsOffline && !moved) return;
      deviceIsOffline = false;
      tell('deviceBack');
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };
}

let current = createConnection();

/** The one each client feeds from its fetch and the device's network state. */
export const connection: Connection = {
  observe: (answer, asked) => current.observe(answer, asked),
  deviceOffline: () => current.deviceOffline(),
  deviceOnline: (kind) => current.deviceOnline(kind),
  subscribe: (listener) => current.subscribe(listener),
};

/** Tests only: a request the last test left unanswered still says `lost` after 20 s, to nobody listening now (sc-28117). */
export function __freshConnection(): void {
  current = createConnection();
}

/** Rejects with `unanswered()` once `ms` pass with no answer. A load given as a promise carries on unwatched; one given as a function is handed a signal that aborts it then, so a request stuck on a dead connection lets it go (sc-106642). */
export function answeredWithin<T>(
  load: Promise<T> | ((signal: AbortSignal) => Promise<T>),
  unanswered: () => unknown,
  ms: number = NO_ANSWER_MS,
  timers: Timers = globalTimers,
): Promise<T> {
  const asked = new AbortController();
  const loading = typeof load === 'function' ? load(asked.signal) : load;

  return new Promise<T>((resolve, reject) => {
    const timer = timers.set(() => {
      reject(unanswered());
      asked.abort();
    }, ms);

    loading.then(
      (value) => {
        timers.clear(timer);
        resolve(value);
      },
      (error: unknown) => {
        timers.clear(timer);
        reject(error);
      },
    );
  });
}
