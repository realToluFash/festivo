/** The server's time, from each response's `Date` header (RFC 9110 §6.6.1): the device clock is never trusted (sc-3585). */
export interface ServerClock {
  /** Re-measures the offset; a missing or unreadable header keeps the last one. */
  observe(date: string | null): void;
  now(): Date;
  /** The device's own time, which a countdown already showing counts on (sc-134137). */
  device(): number;
  /** How far the server's time is ahead of the device's, in milliseconds, as last measured. */
  offset(): number;
}

/** How long a reading counts toward the offset: long enough to catch one taken quickly after its second turned, short enough that a device clock set by hand is followed within it. */
export const READINGS_KEPT_MS = 30_000;

/** A reading this far below another is no late answer: one of the clocks was set, and the readings before it are dropped. */
export const CLOCK_MOVED_MS = 10_000;

/** A `Date` header is the server's second, cut down, read once the answer has come back, so each reading is at most the true offset: the offset is the highest of the last half minute's (sc-134137). */
export function createServerClock(device: () => number = () => Date.now()): ServerClock {
  let offset = 0;
  let readings: { at: number; offset: number }[] = [];

  return {
    observe(date) {
      const server = date == null ? Number.NaN : Date.parse(date);
      if (Number.isNaN(server)) return;
      const at = device();
      const reading = { at, offset: server - at };
      readings = [
        ...readings.filter(
          (one) =>
            one.at <= at &&
            at - one.at < READINGS_KEPT_MS &&
            one.offset - reading.offset <= CLOCK_MOVED_MS,
        ),
        reading,
      ];
      offset = Math.max(...readings.map((one) => one.offset));
    },
    now: () => new Date(device() + offset),
    device,
    offset: () => offset,
  };
}

/** The one both clients read, fed by the API client on every response. */
export const serverClock = createServerClock();
