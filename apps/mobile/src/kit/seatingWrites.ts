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
  done?: (seating: Seating) => void;
  refused?: () => void;
}

export interface WriterHooks {
  adopt: (seating: Seating) => void;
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
  let unsaved: (() => void) | null = null;

  const attempt = async (send: Send, options: WriteOptions, tries: number): Promise<void> => {
    try {
      const now = await send(latest);
      latest = now;
      hooks.adopt(now);
      hooks.saveLine('saved');
      unsaved = null;
      hooks.accepted(options.field);
      options.done?.(now);
    } catch (error) {
      if (error instanceof ApiError && error.status === 412) {
        hooks.saveLine('saved');
        hooks.changed(error, options.item ?? null);
        options.refused?.();
        return;
      }
      if (error instanceof ApiError && error.status < 500) {
        hooks.saveLine('saved');
        hooks.refused(error, options.field);
        options.refused?.();
        return;
      }
      if (tries >= STEP_TRIES) {
        unsaved = () => {
          hooks.saveLine('saving');
          enqueue(() => attempt(send, options, 1));
        };
        hooks.saveLine('notSaved');
        return;
      }
      hooks.saveLine('retrying');
      await wait(STEP_RETRY_MS * tries);
      await attempt(send, options, tries + 1);
    }
  };

  const enqueue = (turn: () => Promise<void>): Promise<void> => {
    queue = queue.then(turn);
    return queue;
  };

  const write = (send: Send, options: WriteOptions = {}): Promise<void> => {
    hooks.saveLine('saving');
    return enqueue(() => attempt(send, options, 1));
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
    tryAgain: () => unsaved?.(),
    /** Adds once, then places what was added as a write of its own, so a dropped placing never adds twice. */
    add: (
      made: () => Promise<{ seating: Seating; id: string }>,
      then: (seating: Seating, id: string) => Send | null,
      options: WriteOptions = {},
    ): Promise<void> => {
      let id = '';
      let placed: Promise<void> = Promise.resolve();

      return write(
        async () => {
          const one = await made();
          id = one.id;
          return one.seating;
        },
        {
          done: (now) => {
            const place = then(now, id);
            if (place == null) options.done?.(now);
            else placed = write(place, options);
          },
        },
      ).then(() => placed);
    },
  };
}

export type SeatingWriter = ReturnType<typeof seatingWriter>;
