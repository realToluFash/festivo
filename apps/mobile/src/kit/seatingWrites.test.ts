import { ApiError, type Seating, type SeatingPlan, type SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type WriterHooks, seatingWriter } from './seatingWrites.ts';

const tableAt = (version: number, xCm = 500): SeatingTable =>
  ({ id: 't9', name: '9', xCm, yCm: 400, version }) as SeatingTable;

const seatingWith = (...tables: SeatingTable[]): Seating =>
  ({ plan: { tables, rows: [], singleSeats: [] } as unknown as SeatingPlan }) as Seating;

const dropped = () => new ApiError({ type: 'about:blank', title: 'Bad gateway', status: 502 });

const hooks = (changed = vi.fn()): WriterHooks => ({
  adopt: vi.fn(),
  started: vi.fn(),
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

  it('says which table was added once it is on the plan', async () => {
    const said = hooks();
    const writer = seatingWriter(said);
    const added = seatingWith(tableAt(1));
    const done = vi.fn(() => expect(said.adopt).toHaveBeenCalledWith(added));

    await writer.add(() => Promise.resolve({ seating: added, id: 't9' }), done);

    expect(done).toHaveBeenCalledExactlyOnceWith(added, 't9');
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

  describe('with a step that could not be sent (sc-215610)', () => {
    const lines = (said: WriterHooks) => vi.mocked(said.saveLine).mock.calls.map(([line]) => line);
    const sent: string[] = [];
    let down: Set<string>;
    const step = (name: string) => () => {
      sent.push(name);
      return down.has(name)
        ? Promise.reject(new TypeError('Network request failed'))
        : Promise.resolve(seatingWith(tableAt(1)));
    };

    beforeEach(() => {
      sent.length = 0;
      down = new Set(['first']);
    });

    it('says Saved only once the last of several is saved', async () => {
      down.clear();
      const said = hooks();
      const writer = seatingWriter(said);
      await Promise.all([writer.write(step('first')), writer.write(step('second'))]);

      expect(lines(said)).toEqual(['saving', 'saving', 'saving', 'saved']);
      expect(said.started).toHaveBeenCalledTimes(2);
    });

    it('still says it is not saved after another is, and Try again sends it', async () => {
      const said = hooks();
      const writer = seatingWriter(said);
      await Promise.all([
        writer.write(step('first'), { sets: { id: 't1', change: { xCm: 1 } } }),
        writer.write(step('second'), { sets: { id: 't2', change: { xCm: 1 } } }),
      ]);
      expect(sent).toEqual(['first', 'first', 'first', 'second']);
      expect(lines(said).at(-1)).toBe('notSaved');

      down.clear();
      writer.tryAgain();
      await vi.waitFor(() => expect(lines(said).at(-1)).toBe('saved'));
      expect(sent.at(-1)).toBe('first');
    });

    it.each(['before', 'after'] as const)(
      'lets it go for a newer one of the same, made %s it failed',
      async (when) => {
        const said = hooks();
        const writer = seatingWriter(said);
        const first = writer.write(step('first'), { sets: { id: 't1', change: { xCm: 1 } } });
        if (when === 'after') await first;
        await writer.write(step('second'), { sets: { id: 't1', change: { xCm: 1 } } });
        expect(lines(said).at(-1)).toBe('saved');

        sent.length = 0;
        writer.tryAgain();
        await writer.write(step('third'));
        expect(sent).toEqual(['third']);
      },
    );

    it('sends again only the fields no newer write has set', async () => {
      const said = hooks();
      const writer = seatingWriter(said);
      const changes: object[] = [];
      let connected = false;
      const send = (_: Seating | null, change: object) => {
        if (!connected) return Promise.reject(new TypeError('Network request failed'));
        changes.push(change);
        return Promise.resolve(seatingWith(tableAt(1)));
      };
      await writer.write(send, { sets: { id: 't1', change: { widthCm: 90, lengthCm: 200 } } });
      connected = true;
      await writer.write(send, { sets: { id: 't1', change: { widthCm: 100 } } });
      expect(lines(said).at(-1)).toBe('notSaved');

      writer.tryAgain();
      await vi.waitFor(() => expect(lines(said).at(-1)).toBe('saved'));
      expect(changes).toEqual([{ widthCm: 100 }, { lengthCm: 200 }]);
    });

    const moved = { sets: { id: 't1', change: { xCm: 1 } } };
    const deletes = (id: string | undefined) => id === 't1';

    it('lets go of what is unsent for an item once it is deleted, and of nothing else', async () => {
      down.add('other');
      const said = hooks();
      const writer = seatingWriter(said);
      await writer.write(step('first'), moved);
      await writer.write(step('other'), { sets: { id: 't2', change: { xCm: 1 } } });
      await writer.write(step('delete'), { deletes });
      expect(lines(said).at(-1)).toBe('notSaved');

      down.clear();
      sent.length = 0;
      writer.tryAgain();
      await vi.waitFor(() => expect(lines(said).at(-1)).toBe('saved'));
      expect(sent).toEqual(['other']);
    });

    it('does not send a move tried again while its item is being deleted', async () => {
      const said = hooks();
      const writer = seatingWriter(said);
      await writer.write(step('first'), moved);
      sent.length = 0;
      void writer.write(step('delete'), { deletes });
      writer.tryAgain();
      await vi.waitFor(() => expect(lines(said).at(-1)).toBe('saved'));
      expect(sent).toEqual(['delete']);
    });

    it('keeps what is unsent for an item whose delete is refused', async () => {
      const said = hooks();
      const writer = seatingWriter(said);
      await writer.write(step('first'), moved);
      await writer.write(
        () => Promise.reject(new ApiError({ type: 'x', title: '', status: 412 })),
        { deletes },
      );
      expect(lines(said).at(-1)).toBe('notSaved');
    });

    it('says a change that no longer fits, and sends nothing', async () => {
      const said = hooks();
      const unfit = vi.fn();
      await seatingWriter(said).write(() => null, { ...moved, unfit });
      expect(unfit).toHaveBeenCalledOnce();
      expect(said.adopt).not.toHaveBeenCalled();
      expect(lines(said).at(-1)).toBe('saved');
    });
  });
});
