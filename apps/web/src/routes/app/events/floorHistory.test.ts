import { type SeatingPlan, type SeatingTable } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  HISTORY_CAP,
  type History,
  type Made,
  NO_HISTORY,
  type RoomStep,
  placeStep,
  prepared,
  recorded,
  saw,
  shownBy,
  stepped,
} from './floorHistory.ts';

function table(id: string, xCm: number, more: Partial<SeatingTable> = {}): SeatingTable {
  return {
    id,
    name: `Table ${id.slice(1)}`,
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm,
    yCm: 300,
    unusableSeats: [],
    seated: [],
    version: 1,
    changedBy: null,
    ...more,
  } as unknown as SeatingTable;
}

function planOf(tables: SeatingTable[]): SeatingPlan {
  return {
    id: 'plan_1',
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    sections: [],
    tables,
    rows: [],
    singleSeats: [],
    features: [],
  } as unknown as SeatingPlan;
}

const name = (id: string) => `Table ${id.slice(1)}`;

function moved(history: History, plan: SeatingPlan, ids: string[], by: number): History {
  const step = placeStep(
    plan,
    ids.map((id) => {
      const one = plan.tables.find((t) => t.id === id)!;

      return { kind: 'table' as const, id, version: one.version, xCm: one.xCm + by, yCm: 300 };
    }),
    name,
  )!;
  const after = planOf(
    plan.tables.map((one) =>
      ids.includes(one.id) ? { ...one, xCm: one.xCm + by, version: one.version + 1 } : one,
    ),
  );

  return recorded(history, step, after);
}

function made(id: string): Made {
  return {
    id,
    name: name(id),
    item: { kind: 'table', name: name(id), sectionId: null, xCm: 100, yCm: 300 },
  };
}

describe('the room’s history', () => {
  const plan = planOf([table('t1', 100), table('t2', 400), table('t3', 700)]);

  it('makes one step of a move however many items it changed, leaving out those that did not move', () => {
    const step = placeStep(
      plan,
      [
        { kind: 'table', id: 't1', version: 1, xCm: 150, yCm: 300 },
        { kind: 'table', id: 't2', version: 1, xCm: 400, yCm: 300 },
      ],
      name,
    );

    expect(step).toEqual({
      kind: 'place',
      changes: [
        {
          id: 't1',
          kind: 'table',
          name: 'Table 1',
          before: { xCm: 100, yCm: 300, rotation: 0, widthCm: 180, lengthCm: 180 },
          after: { xCm: 150, yCm: 300, rotation: 0, widthCm: 180, lengthCm: 180 },
        },
      ],
    });
  });

  it('undoes a move back to where each item was, and offers it to Redo', () => {
    const history = moved(NO_HISTORY, plan, ['t1', 't2'], 50);
    const now = planOf([
      table('t1', 150, { version: 2 }),
      table('t2', 450, { version: 2 }),
      table('t3', 700),
    ]);
    const undo = prepared(history, 'undo', now);

    expect(undo.kind).toBe('send');
    if (undo.kind !== 'send') return;
    expect(undo.acts).toEqual([
      {
        act: 'place',
        items: [
          { id: 't1', kind: 'table', xCm: 100, yCm: 300, rotation: 0, widthCm: 180, lengthCm: 180 },
          { id: 't2', kind: 'table', xCm: 400, yCm: 300, rotation: 0, widthCm: 180, lengthCm: 180 },
        ],
      },
    ]);
    const after = stepped(
      history,
      undo,
      planOf([table('t1', 100, { version: 3 }), table('t2', 400, { version: 3 })]),
      {},
    );

    expect(after.past).toHaveLength(0);
    expect(after.future).toHaveLength(1);
    const redo = prepared(
      after,
      'redo',
      planOf([table('t1', 100, { version: 3 }), table('t2', 400, { version: 3 })]),
    );

    expect(redo.kind === 'send' && redo.acts[0]).toMatchObject({
      act: 'place',
      items: [{ xCm: 150 }, { xCm: 450 }],
    });
  });

  it('has nothing to step to with no history', () => {
    expect(prepared(NO_HISTORY, 'undo', plan)).toEqual({ kind: 'none' });
    expect(prepared(NO_HISTORY, 'redo', plan)).toEqual({ kind: 'none' });
  });

  it('empties Redo on a new change', () => {
    const history = moved(NO_HISTORY, plan, ['t1'], 50);
    const undo = prepared(history, 'undo', planOf([table('t1', 150, { version: 2 })]));

    if (undo.kind !== 'send') throw new Error('expected a send');
    const back = planOf([table('t1', 100, { version: 3 }), table('t2', 400), table('t3', 700)]);
    const undone = stepped(history, undo, back, {});

    expect(undone.future).toHaveLength(1);
    expect(moved(undone, back, ['t2'], 10).future).toHaveLength(0);
  });

  it('keeps the last 100 steps', () => {
    let history = NO_HISTORY;
    let now = plan;

    for (let n = 0; n < HISTORY_CAP + 5; n += 1) {
      history = moved(history, now, ['t1'], 1);
      now = planOf([
        { ...now.tables[0]!, xCm: now.tables[0]!.xCm + 1, version: now.tables[0]!.version + 1 },
      ]);
    }
    expect(history.past).toHaveLength(HISTORY_CAP);
  });

  it('skips one item a colleague changed, with their name, and undoes the rest', () => {
    const history = moved(NO_HISTORY, plan, ['t1', 't2'], 50);
    const now = planOf([
      table('t1', 150, { version: 2 }),
      table('t2', 900, { version: 3, changedBy: 'Ada' }),
    ]);
    const undo = prepared(history, 'undo', now);

    if (undo.kind !== 'send') throw new Error('expected a send');
    expect(undo.skipped).toEqual([{ name: 'Table 2', by: 'Ada', gone: false }]);
    expect(undo.acts[0]).toMatchObject({ act: 'place', items: [{ id: 't1', xCm: 100 }] });
  });

  it('skips one item changed with no name, and one deleted since', () => {
    const history = moved(NO_HISTORY, plan, ['t1', 't2'], 50);
    const nameless = prepared(
      history,
      'undo',
      planOf([table('t1', 150, { version: 2 }), table('t2', 0, { version: 9 })]),
    );
    const deleted = prepared(history, 'undo', planOf([table('t1', 150, { version: 2 })]));

    expect(nameless.kind === 'send' && nameless.skipped).toEqual([
      { name: 'Table 2', by: null, gone: false },
    ]);
    expect(deleted.kind === 'send' && deleted.skipped).toEqual([
      { name: 'Table 2', by: null, gone: true },
    ]);
  });

  it('sends nothing when every item was changed since, and the step leaves the history', () => {
    const history = moved(moved(NO_HISTORY, plan, ['t3'], 5), plan, ['t1', 't2'], 50);
    const undo = prepared(
      history,
      'undo',
      planOf([table('t1', 0, { version: 7 }), table('t3', 705, { version: 2 })]),
    );

    expect(undo.kind).toBe('skippedAll');
    if (undo.kind !== 'skippedAll') return;
    expect(undo.skipped).toHaveLength(2);
    expect(undo.history.past).toHaveLength(1);
  });

  it('never skips an item for your own later save that is not a step', () => {
    const history = moved(NO_HISTORY, plan, ['t1'], 50);
    const renamed = planOf([table('t1', 150, { version: 5, name: 'Top' })]);
    const undo = prepared(saw(history, ['t1'], renamed), 'undo', renamed);

    expect(undo.kind === 'send' && undo.skipped).toEqual([]);
  });

  it('undoes an add by removing only empty items, and refuses it whole once a guest sits in one', () => {
    const history = recorded(
      NO_HISTORY,
      { kind: 'add', made: [made('t4')] },
      planOf([table('t4', 100)]),
    );
    const empty = prepared(history, 'undo', planOf([table('t4', 100)]));
    const seated = prepared(
      history,
      'undo',
      planOf([
        table('t4', 100, { seated: [{ guestId: 'g1' }] } as unknown as Partial<SeatingTable>),
      ]),
    );

    expect(empty.kind === 'send' && empty.acts).toEqual([
      { act: 'remove', items: [made('t4')], emptyOnly: true },
    ]);
    expect(empty.kind === 'send' && shownBy(empty.step, 'undo')).toEqual([]);
    expect(seated.kind).toBe('seatsChanged');
    expect(seated.kind === 'seatsChanged' && seated.history.past).toHaveLength(0);
  });

  it('undoes a deletion by putting its items back with their guests, and knows them by their new ids after', () => {
    const step: RoomStep = { kind: 'delete', made: [made('t1')] };
    const history = moved(recorded(NO_HISTORY, step, planOf([])), plan, ['t2'], 10);
    const first = prepared(history, 'undo', planOf([table('t2', 410, { version: 2 })]));

    if (first.kind !== 'send') throw new Error('expected a send');
    const afterMove = stepped(history, first, plan, {});
    const undo = prepared(afterMove, 'undo', planOf([table('t2', 400, { version: 3 })]));

    if (undo.kind !== 'send') throw new Error('expected a send');
    expect(undo.acts).toEqual([{ act: 'restore', items: [made('t1')], guests: true }]);
    expect(shownBy(undo.step, 'undo')).toEqual(['t1']);
    const back = planOf([table('t9', 100), table('t2', 400, { version: 3 })]);
    const after = stepped(afterMove, undo, back, { t1: 't9' });
    const redo = prepared(after, 'redo', back);

    expect(redo.kind === 'send' && redo.acts).toEqual([
      { act: 'remove', items: [{ ...made('t1'), id: 't9' }], emptyOnly: false },
    ]);
  });

  it('undoes a Restore of several steps in reverse, and only what it saved', () => {
    const many: RoomStep = {
      kind: 'many',
      steps: [
        { kind: 'name', changes: [{ id: 't1', name: 'Table 1', before: 'Table 1', after: 'Top' }] },
        {
          kind: 'section',
          changes: [{ id: 't2', kind: 'table', name: 'Table 2', before: null, after: 's1' }],
        },
      ],
    };
    const history = recorded(NO_HISTORY, many, plan);
    const undo = prepared(history, 'undo', plan);

    expect(undo.kind === 'send' && undo.acts).toEqual([
      { act: 'section', items: [{ id: 't2', kind: 'table', sectionId: null }] },
      { act: 'name', items: [{ id: 't1', name: 'Table 1' }] },
    ]);
  });
});
