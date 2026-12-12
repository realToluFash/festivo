import { NO_ANSWER_MS, type Timers, answeredWithin, globalTimers } from './connection.ts';

/** A phone or a browser opens only a few connections to Soirely, so a long conversation read all at once queues a countdown's start and its Cancel behind it (sc-134137). This reads two at a time, in order, and fails as `Promise.all` does. Once `stopped` says so, it starts no more reads, so a read asked again replaces this one rather than adding to it. */
export const READS_AT_ONCE = 2;

export async function readFewAtATime<T>(
  ids: readonly string[],
  read: (id: string) => Promise<T>,
  stopped: () => boolean = () => false,
): Promise<T[]> {
  const found = new Array<T>(ids.length);
  let next = 0;
  const reader = async () => {
    while (next < ids.length && !stopped()) {
      const at = next;
      next += 1;
      found[at] = await read(ids[at] as string);
    }
  };
  await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE, ids.length) }, reader));

  return found;
}

/** A read the area no longer wants, never started. */
export class ReadStopped extends Error {
  constructor() {
    super('read stopped before it started');
  }
}

/** A read that went unanswered for its whole turn, let go so the next can start. */
export class ReadUnanswered extends Error {
  constructor() {
    super('read went unanswered');
  }
}

export type ReadGate = (<T>(
  read: (signal: AbortSignal) => Promise<T>,
  stopped?: () => boolean,
) => Promise<T>) & {
  /** A write that cannot wait its turn (a countdown's start, its Cancel). Android counts a host's five requests by its name alone, so Soirely's live lines on another port hold some of them, and a read out could still leave the write queued behind it (qa4's #151533 on sc-134137). Every read out is aborted to free its connection, no read starts until the write is answered or has gone `ms` unanswered, and the aborted reads are asked again then, so their callers never see the abort. */
  write: <T>(write: () => Promise<T>) => Promise<T>;
};

/** Every read an area makes waits its turn here, so no more than `atOnce` are out at once however often the area reads again, and a write (a countdown's start, its Cancel) always finds a connection free: Android opens five to a host, iOS four (sc-134137). A read whose `stopped` says so by its turn never starts, and rejects with ReadStopped. A turn lasts `ms` at most: a read on a connection gone silent is aborted and rejects with ReadUnanswered, and its turn goes to the next. */
export function createReadGate(
  atOnce = READS_AT_ONCE,
  ms = NO_ANSWER_MS,
  timers: Timers = globalTimers,
): ReadGate {
  let out = 0;
  let writing = 0;
  let asked = 0;
  const waiting: { at: number; turn: () => void }[] = [];
  const running = new Set<() => void>();
  const next = () => {
    while (writing === 0 && out < atOnce && waiting.length > 0) waiting.shift()?.turn();
  };
  const queue = (at: number, turn: () => void) => {
    const before = waiting.findIndex((one) => one.at > at);
    waiting.splice(before === -1 ? waiting.length : before, 0, { at, turn });
  };

  const read = <T>(
    load: (signal: AbortSignal) => Promise<T>,
    stopped: () => boolean = () => false,
  ) =>
    new Promise<T>((resolve, reject) => {
      const at = asked;
      asked += 1;
      const turn = () => {
        if (stopped()) {
          reject(new ReadStopped());
          return;
        }
        out += 1;
        const made = new AbortController();
        let yielded = false;
        const makeWay = () => {
          yielded = true;
          made.abort();
        };
        running.add(makeWay);
        Promise.resolve()
          .then(() =>
            answeredWithin(
              (signal) => {
                signal.addEventListener('abort', () => made.abort());
                return load(made.signal);
              },
              () => new ReadUnanswered(),
              ms,
              timers,
            ),
          )
          .then(resolve, (error: unknown) => {
            if (yielded) queue(at, turn);
            else reject(error);
          })
          .finally(() => {
            running.delete(makeWay);
            out -= 1;
            next();
          });
      };
      queue(at, turn);
      next();
    });

  const write = <T>(send: () => Promise<T>): Promise<T> => {
    writing += 1;
    for (const makeWay of [...running]) makeWay();
    const going = new Promise<T>((resolve) => {
      resolve(send());
    });

    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      writing -= 1;
      next();
    };
    answeredWithin(going, () => new Error('write unanswered'), ms, timers)
      .catch(() => undefined)
      .finally(release);

    return going;
  };

  return Object.assign(read, { write });
}
