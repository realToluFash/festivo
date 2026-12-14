import { ApiError, type Seating, type SeatingPlan, type SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { describe, expect, it, vi } from 'vitest';

import { type WriterHooks, seatingWriter } from './seatingWrites.ts';

const tableAt = (version: number, xCm = 500): SeatingTable =>
  ({ id: 't9', name: '9', xCm, yCm: 400, version }) as SeatingTable;

const seatingWith = (...tables: SeatingTable[]): Seating =>
  ({ plan: { tables, rows: [], singleSeats: [] } as unknown as SeatingPlan }) as Seating;

const dropped = () => new ApiError({ type: 'about:blank', title: 'Bad gateway', status: 502 });

const hooks = (changed = vi.fn()): WriterHooks => ({
  adopt: vi.fn(),
  saveLine: vi.fn(),
  changed,
  refused: vi.fn(),
  accepted: vi.fn(),
  wait: () => Promise.resolve(),
});

describe("The tablet's writes", () => {
  it('sends a second step on one item at the version the first came back with', async () => {
    const changed = vi.fn();
    const writer = seatingWriter(hooks(changed));
    const table: FloorItem = { kind: 'table', one: tableAt(4) };
    writer.seen(seatingWith(table.one));
    const sentAt: number[] = [];
    let version = 4;
    const send = (latest: Seating | null) => {
      const now = latest?.plan?.tables.find((one) => one.id === 't9')?.version ?? 0;
      sentAt.push(now);
      if (now !== version)
        return Promise.reject(new ApiError({ type: 'x', title: '', status: 412 }));
      version += 1;
      return Promise.resolve(seatingWith(tableAt(version)));
    };

    const first = writer.write(send, { item: table });
    const second = writer.write(send, { item: table });
    await Promise.all([first, second]);

    expect(sentAt).toEqual([4, 5]);
    expect(changed).not.toHaveBeenCalled();
  });

  it('adds a table once when its placing drops and is retried', async () => {
    const writer = seatingWriter(hooks());
    const addSeatingTable = vi.fn(() =>
      Promise.resolve({ seating: seatingWith(tableAt(1)), id: 't9' }),
    );
    const arrangeSeating = vi
      .fn<() => Promise<Seating>>()
      .mockRejectedValueOnce(dropped())
      .mockResolvedValue(seatingWith(tableAt(2, 300)));

    await writer.add(addSeatingTable, () => arrangeSeating);

    expect(addSeatingTable).toHaveBeenCalledTimes(1);
    expect(arrangeSeating).toHaveBeenCalledTimes(2);
  });

  it('says saving before its send resolves', async () => {
    const said = hooks();
    const writer = seatingWriter(said);
    let resolve: (seating: Seating) => void = () => {};
    const sent = new Promise<Seating>((done) => (resolve = done));
    const written = writer.write(() => sent);

    expect(said.saveLine).toHaveBeenCalledWith('saving');
    expect(said.saveLine).not.toHaveBeenCalledWith('saved');
    resolve(seatingWith(tableAt(1)));
    await written;
    expect(said.saveLine).toHaveBeenLastCalledWith('saved');
  });
});
