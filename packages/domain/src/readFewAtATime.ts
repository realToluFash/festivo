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
