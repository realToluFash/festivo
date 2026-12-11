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

export type ReadGate = <T>(
  read: (signal: AbortSignal) => Promise<T>,
  stopped?: () => boolean,
) => Promise<T>;

/** Every read an area makes waits its turn here, so no more than `atOnce` are out at once however often the area reads again, and a write (a countdown's start, its Cancel) always finds a connection free: Android opens five to a host, iOS four (sc-134137). A read whose `stopped` says so by its turn never starts, and rejects with ReadStopped. A turn lasts `ms` at most: a read on a connection gone silent is aborted and rejects with ReadUnanswered, and its turn goes to the next. */
export function createReadGate(
  atOnce = READS_AT_ONCE,
  ms = NO_ANSWER_MS,
  timers: Timers = globalTimers,
): ReadGate {
  let out = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    while (out < atOnce && waiting.length > 0) waiting.shift()?.();
  };

  return <T>(read: (signal: AbortSignal) => Promise<T>, stopped: () => boolean = () => false) =>
    new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        if (stopped()) {
          reject(new ReadStopped());
          return;
        }
        out += 1;
        Promise.resolve()
          .then(() => answeredWithin(read, () => new ReadUnanswered(), ms, timers))
          .then(resolve, reject)
          .finally(() => {
            out -= 1;
            next();
          });
      });
      next();
    });
}
