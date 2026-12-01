import { ApiError, ApiUnreachableError } from '@soirely/api-client';
import type { Freshness, SeatPlateOptions } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { afterReadAgain, dishesOnOpen, dishesUnread, readPlates } from './plateDishes.ts';

const seats: SeatPlateOptions[] = [];

describe('dishesOnOpen', () => {
  it('reads again when the form opens on a plate draft, as after a turn remounts it', () => {
    expect(dishesOnOpen('plate')).toBe('reading');
  });

  it('asks nothing until Change a plate is chosen', () => {
    expect(dishesOnOpen('table')).toBe('notAsked');
    expect(dishesOnOpen(null)).toBe('notAsked');
  });
});

describe('dishesUnread', () => {
  it('holds the unread line only once a read has failed or found no connection', () => {
    expect(dishesUnread('unread')).toBe(true);
    expect(dishesUnread('offline')).toBe(true);
    expect(dishesUnread('notAsked')).toBe(false);
    expect(dishesUnread('reading')).toBe(false);
    expect(dishesUnread(seats)).toBe(false);
  });
});

describe('afterReadAgain', () => {
  it('reads nothing offline: the dishes stay unread and the connection line is said', () => {
    expect(afterReadAgain('unread', 'offline')).toEqual({
      dishes: 'unread',
      offline: true,
      say: 'offline',
    });
  });

  it('keeps the unread line, saying nothing new, when the read fails again', () => {
    expect(afterReadAgain('offline', 'unread')).toEqual({
      dishes: 'unread',
      offline: false,
      say: null,
    });
  });

  it('puts the dishes in the line’s place and says they are read', () => {
    expect(afterReadAgain('unread', seats)).toEqual({ dishes: seats, offline: false, say: 'read' });
  });
});

describe('readPlates', () => {
  const where = { eventId: 'ev-7', table: 'table-1' };
  const live: Freshness = { state: 'connected', asOf: new Date(0) };
  const noConnection: Freshness = { state: 'noConnection', asOf: null, waiting: 0 };
  const guest = { seat: 'Seat 3', name: 'Ana Souza', allergy: 'tree nuts', dish: 'Bacalhau' };
  const seated = [{ seat: guest.seat, guest: guest.name }] as unknown as SeatPlateOptions[];

  afterEach(() => {
    vi.useRealTimers();
  });

  const carried = `${guest.name}, ${guest.seat}: ${guest.allergy}, ${guest.dish}`;

  async function failedLine(
    load: () => Promise<SeatPlateOptions[]>,
    now = () => live,
    wait: () => Promise<unknown> = () => Promise.resolve(),
  ) {
    const log = vi.fn();
    const read = readPlates(where, load, now, log);
    await wait();
    expect(await read).toBe('unread');
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0]![0] as string;
    expect(line).toContain('event ev-7');
    expect(line).toContain('table table-1');
    for (const said of Object.values(guest)) expect(line).not.toContain(said);

    return line;
  }

  it('logs a non-2xx answer with its status and its problem type and title, and none of the guest it carries', async () => {
    const problem = {
      type: 'https://soirely.com/errors/forbidden',
      title: 'Forbidden',
      status: 403,
      detail: carried,
      violations: [{ propertyPath: guest.seat, message: carried, code: 'plate' }],
    };
    const line = await failedLine(() => Promise.reject(new ApiError(problem)));
    expect(line).toContain('status 403');
    expect(line).toContain('https://soirely.com/errors/forbidden "Forbidden"');
    expect(line).toContain('Floor connected');
  });

  it('logs a read given up after twenty seconds with nothing back', async () => {
    vi.useFakeTimers();
    const line = await failedLine(
      () => new Promise(() => undefined),
      () => live,
      () => vi.advanceTimersByTimeAsync(20_000),
    );
    expect(line).toContain('status none, timed out after 20 s');
    expect(line).toContain('Floor connected');
  });

  it("logs the network error's own message when no answer came, none of the guest under it, and Floor's state then", async () => {
    let now: Freshness = live;
    const line = await failedLine(
      () => {
        now = noConnection;
        const failed = new TypeError('Network request failed', { cause: carried });

        return Promise.reject(new ApiUnreachableError(failed));
      },
      () => now,
    );
    expect(line).toContain('status none, Network request failed');
    expect(line).toContain('Floor noConnection');
  });

  it('logs nothing on a good read', async () => {
    const log = vi.fn();
    expect(
      await readPlates(
        where,
        () => Promise.resolve(seated),
        () => live,
        log,
      ),
    ).toBe(seated);
    expect(log).not.toHaveBeenCalled();
  });

  it('sends no read and logs nothing with No connection', async () => {
    const log = vi.fn();
    const load = vi.fn(() => Promise.resolve(seated));
    expect(await readPlates(where, load, () => noConnection, log)).toBe('offline');
    expect(load).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
