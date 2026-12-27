import { ApiError, type Seating } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';

import type { SaveLine } from './seatingArrange.ts';

const STEP_TRIES = 3;
const STEP_RETRY_MS = 800;

/** A write's request, built when its turn comes from the newest seating adopted, so it goes at the newest versions. */
export type Send = (latest: Seating | null) => Promise<Seating>;

export interface WriteOptions {
  field?: string | undefined;
  item?: FloorItem | null;
  /** What the write sets: a newer write of the same takes the place of one that could not be sent. */
  sets?: string | undefined;
  done?: (seating: Seating) => void;
  refused?: () => void;
}

interface Write {
  send: Send;
  options: WriteOptions;
}

export interface WriterHooks {
  adopt: (seating: Seating) => void;
  started: () => void;
  saveLine: (line: SaveLine) => void;
  changed: (error: ApiError, item: FloorItem | null) => void;
  refused: (error: ApiError, field: string | undefined) => void;
  accepted: (field: string | undefined) => void;
  wait?: (ms: number) => Promise<void>;
}

export function newestOf(latest: Seating | null, item: FloorItem): FloorItem {
  const plan = latest?.plan;
  if (plan == null) return item;
  const id = item.one.id;
  if (item.kind === 'table') {
    const one = plan.tables.find((table) => table.id === id);
    return one == null ? item : { kind: 'table', one };
  }
  if (item.kind === 'row') {
    const one = plan.rows.find((row) => row.id === id);
    return one == null ? item : { kind: 'row', one };
  }
  const one = plan.singleSeats.find((seat) => seat.id === id);

  return one == null ? item : { kind: 'seat', one };
}

/** The tablet's writes, one at a time in the order made; a dropped connection retries only the write it dropped. */
export function seatingWriter(first: WriterHooks) {
  let hooks = first;
  const wait = (ms: number) =>
    hooks.wait?.(ms) ?? new Promise<void>((done) => setTimeout(done, ms));
  let latest: Seating | null = null;
  let queue: Promise<void> = Promise.resolve();
  let waiting = 0;
  let unsaved: Write[] = [];
  const newest = new Map<string, Write>();

  const line = (): SaveLine => (unsaved.length > 0 ? 'notSaved' : waiting > 0 ? 'saving' : 'saved');
  const ended = () => {
    waiting -= 1;
    hooks.saveLine(line());
  };

  const attempt = async (one: Write, tries: number): Promise<void> => {
    const { send, options } = one;
    try {
      const now = await send(latest);
      latest = now;
      hooks.adopt(now);
      ended();
      hooks.accepted(options.field);
      options.done?.(now);
    } catch (error) {
      if (error instanceof ApiError && error.status === 412) {
        ended();
        hooks.changed(error, options.item ?? null);
        options.refused?.();
        return;
      }
      if (error instanceof ApiError && error.status < 500) {
        ended();
        hooks.refused(error, options.field);
        options.refused?.();
        return;
      }
      if (tries >= STEP_TRIES) {
        if (options.sets == null || newest.get(options.sets) === one) unsaved.push(one);
        ended();
        return;
      }
      hooks.saveLine('retrying');
      await wait(STEP_RETRY_MS * tries);
      await attempt(one, tries + 1);
    }
  };

  const enqueue = (one: Write): Promise<void> => {
    waiting += 1;
    hooks.started();
    hooks.saveLine('saving');
    queue = queue.then(() => attempt(one, 1));
    return queue;
  };

  const write = (send: Send, options: WriteOptions = {}): Promise<void> => {
    const one = { send, options };
    if (options.sets != null) {
      newest.set(options.sets, one);
      unsaved = unsaved.filter((was) => was.options.sets !== options.sets);
    }
    return enqueue(one);
  };

  return {
    write,
    /** The newest callbacks, from the screen's last render. */
    listen: (now: WriterHooks) => {
      hooks = now;
    },
    seen: (seating: Seating | null) => {
      latest = seating;
    },
    tryAgain: () => {
      const again = unsaved;
      unsaved = [];
      for (const one of again) void enqueue(one);
    },
    add: (
      made: () => Promise<{ seating: Seating; id: string }>,
      done: (seating: Seating, id: string) => void,
    ): Promise<void> => {
      let id = '';

      return write(
        async () => {
          const one = await made();
          id = one.id;
          return one.seating;
        },
        { done: (now) => done(now, id) },
      );
    },
  };
}

export type SeatingWriter = ReturnType<typeof seatingWriter>;
