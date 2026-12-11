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

export type ReadGate = <T>(read: () => Promise<T>, stopped?: () => boolean) => Promise<T>;

/** Every read an area makes waits its turn here, so no more than `atOnce` are out at once however often the area reads again, and a write (a countdown's start, its Cancel) always finds a connection free: Android opens five to a host, iOS four (sc-134137). A read whose `stopped` says so by its turn never starts, and rejects with ReadStopped. */
export function createReadGate(atOnce = READS_AT_ONCE): ReadGate {
  let out = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    while (out < atOnce && waiting.length > 0) waiting.shift()?.();
  };

  return <T>(read: () => Promise<T>, stopped: () => boolean = () => false) =>
    new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        if (stopped()) {
          reject(new ReadStopped());
          return;
        }
        out += 1;
        Promise.resolve()
          .then(read)
          .then(resolve, reject)
          .finally(() => {
            out -= 1;
            next();
          });
      });
      next();
    });
}
