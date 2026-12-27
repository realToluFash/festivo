import { describe, expect, it } from 'vitest';

import {
  type Slot,
  applied,
  canMove,
  changesFor,
  choose,
  collisionsOf,
  moveKey,
  movedCount,
  notUndoneWords,
  placeWords,
  placesFor,
  reorder,
  restoreOrder,
  touchedBy,
  undone,
} from './runMove.ts';

const slot = (
  id: string,
  start: number,
  length: number | null,
  extra: Partial<Slot> = {},
): Slot => ({
  id,
  title: id,
  start,
  length,
  fixed: false,
  started: false,
  ...extra,
});

const h = (hh: number, mm = 0): number => hh * 60 + mm;

/** The AC's track: Dinner 19:00–20:00, Speeches 20:00–20:30, First dance 20:30–20:45, Cake 20:45–21:00. */
const night = (): Slot[] => [
  slot('Dinner', h(19), 60),
  slot('Speeches', h(20), 30),
  slot('First dance', h(20, 30), 15),
  slot('Cake', h(20, 45), 15),
];

const times = (
  track: readonly Slot[],
  id: string,
  after: { kind: 'after'; id: string } | { kind: 'start' } | { kind: 'end' },
) =>
  Object.fromEntries(
    changesFor(track, id, after.kind === 'after' ? { ...after, title: after.id } : after).map(
      (change) => [change.id, change.to],
    ),
  );

describe('the ripple', () => {
  it('moves Cake after Dinner, opening the items between by its length', () => {
    expect(times(night(), 'Cake', { kind: 'after', id: 'Dinner' })).toEqual({
      Cake: h(20),
      Speeches: h(20, 15),
      'First dance': h(20, 45),
    });
  });

  it('moves Speeches after First dance, closing up the item between', () => {
    expect(times(night(), 'Speeches', { kind: 'after', id: 'First dance' })).toEqual({
      'First dance': h(20),
      Speeches: h(20, 15),
    });
  });

  it('keeps every length', () => {
    const track = night();
    const changes = changesFor(track, 'Cake', { kind: 'after', id: 'Dinner', title: 'Dinner' });
    const after = applied(track, changes);

    expect(after.map((one) => one.length)).toEqual([60, 15, 30, 15]);
    expect(after.map((one) => one.id)).toEqual(['Dinner', 'Cake', 'Speeches', 'First dance']);
  });

  it('puts To the start at the first item’s start', () => {
    expect(times(night(), 'Cake', { kind: 'start' })).toEqual({
      Cake: h(19),
      Dinner: h(19, 15),
      Speeches: h(20, 15),
      'First dance': h(20, 45),
    });
  });

  it('puts To the end after the last item', () => {
    expect(times(night(), 'Dinner', { kind: 'end' })).toEqual({
      Speeches: h(19),
      'First dance': h(19, 30),
      Cake: h(19, 45),
      Dinner: h(20),
    });
  });

  it('moves nothing between for a 0-minute item', () => {
    const track = [slot('A', h(19), 60), slot('Toast', h(20), 0), slot('B', h(20), 30)];

    expect(times(track, 'Toast', { kind: 'after', id: 'B' })).toEqual({ Toast: h(20, 30) });
  });

  it('never moves a fixed-time item, and flags the collision', () => {
    const track = night().map((one) => (one.id === 'First dance' ? { ...one, fixed: true } : one));
    const step = choose(
      track,
      'Cake',
      { kind: 'after', id: 'Dinner', title: 'Dinner' },
      () => true,
    );

    expect(times(track, 'Cake', { kind: 'after', id: 'Dinner' })).toEqual({
      Cake: h(20),
      Speeches: h(20, 15),
    });
    expect(step).toMatchObject({
      kind: 'changes',
      collisions: [{ before: 'Speeches', fixed: 'First dance', at: h(20, 30) }],
    });
  });

  it('lists the changes in their new order', () => {
    const changes = changesFor(night(), 'Cake', { kind: 'after', id: 'Dinner', title: 'Dinner' });

    expect(changes.map((one) => one.id)).toEqual(['Cake', 'Speeches', 'First dance']);
  });
});

describe('the places', () => {
  it('offers To the start, After each item but itself and the one before, and To the end', () => {
    expect(placesFor(night(), 'Speeches').map(placeWords)).toEqual([
      'To the start',
      'After First dance',
      'To the end',
    ]);
  });

  it('offers no To the start to the first item, and no To the end to the last', () => {
    expect(placesFor(night(), 'Dinner').map(placeWords)).toEqual([
      'After Speeches',
      'After First dance',
      'To the end',
    ]);
    expect(placesFor(night(), 'Cake').map(placeWords)).toEqual([
      'To the start',
      'After Dinner',
      'After Speeches',
    ]);
  });

  it('begins after the last done, running or skipped item, with no To the start', () => {
    const track = night().map((one) => (one.id === 'Speeches' ? { ...one, started: true } : one));

    expect(placesFor(track, 'Cake').map(placeWords)).toEqual(['After Speeches']);
    expect(placesFor(track, 'First dance').map(placeWords)).toEqual(['To the end']);
  });

  it('gives a started item no Move', () => {
    const track = night().map((one) => (one.id === 'Dinner' ? { ...one, started: true } : one));

    expect(canMove(track, 'Dinner')).toBe(false);
  });

  it('gives an item with no place left no Move', () => {
    const track = night().map((one) =>
      one.id === 'Cake' ? one : { ...one, started: one.id !== 'First dance' },
    );

    expect(canMove(track, 'Cake')).toBe(true);
    const ended = night().map((one) => (one.id === 'Cake' ? one : { ...one, started: true }));
    expect(canMove(ended, 'Cake')).toBe(false);
  });

  it('gives an item an out-of-order start passed over no Move, so no ripple takes a started item along', () => {
    const track = night().map((one) => (one.id === 'Speeches' ? { ...one, started: true } : one));

    expect(placesFor(track, 'Dinner')).toEqual([]);
    expect(canMove(track, 'Dinner')).toBe(false);
    expect(placesFor(track, 'First dance').map(placeWords)).toEqual(['To the end']);
  });
});

describe('refusals and Undo', () => {
  it('refuses a move that would start an item where it does not fit, naming it', () => {
    const step = choose(night(), 'Cake', { kind: 'start' }, (start) => start < h(20, 30));

    expect(step).toMatchObject({
      kind: 'outside',
      outside: [{ id: 'First dance', to: h(20, 45) }],
    });
  });

  it('restores every time the move changed', () => {
    const track = night();
    const changes = changesFor(track, 'Cake', { kind: 'after', id: 'Dinner', title: 'Dinner' });

    expect(applied(applied(track, changes), undone(changes))).toEqual(track);
  });

  it('flags nothing on a track with room', () => {
    expect(collisionsOf(night())).toEqual([]);
  });
});

describe('a move that changes only the order (pm, 12 Dec)', () => {
  const cues = (): Slot[] => [
    slot('Speeches', h(19, 45), 45),
    slot('Lights down', h(20, 30), 0),
    slot('Sparklers out', h(20, 30), 0),
    slot('First dance', h(20, 30), 15),
  ];
  const after = { kind: 'after', id: 'Sparklers out', title: 'Sparklers out' } as const;

  it('offers the place and changes no time', () => {
    expect(placesFor(cues(), 'Lights down')).toContainEqual(after);
    expect(changesFor(cues(), 'Lights down', after)).toEqual([]);
    expect(choose(cues(), 'Lights down', after, () => true)).toMatchObject({
      kind: 'changes',
      changes: [],
    });
  });

  it('puts the item directly after its place, and Undo puts the order back', () => {
    const before = cues();
    const moved = reorder(before, 'Lights down', after, before);
    expect(moved.map((one) => one.id)).toEqual([
      'Speeches',
      'Sparklers out',
      'Lights down',
      'First dance',
    ]);
    expect(
      restoreOrder(
        moved,
        before.map((one) => one.id),
      ).map((one) => one.id),
    ).toEqual(before.map((one) => one.id));
    expect(reorder(before, 'First dance', { kind: 'start' }, before).map((one) => one.id)[0]).toBe(
      'First dance',
    );
  });

  it('counts the moved item in the toast even when its time stays', () => {
    expect(movedCount([], 'Lights down')).toBe(1);
    expect(movedCount([{ id: 'a', title: 'a', from: 0, to: 5 }], 'a')).toBe(1);
    expect(movedCount([{ id: 'b', title: 'b', from: 0, to: 5 }], 'a')).toBe(2);
  });
});

describe('Undo’s refusals', () => {
  it('says which item stopped it, deleted or changed, or that the connection did', () => {
    expect(notUndoneWords({ title: 'Speeches', deleted: false })).toBe(
      'Not undone. Speeches changed after the move, so the move stands.',
    );
    expect(notUndoneWords({ title: 'Speeches', deleted: true })).toBe(
      'Not undone. Speeches was deleted after the move, so the move stands.',
    );
    expect(notUndoneWords('offline')).toBe('Not undone. Check your connection and try again.');
  });
});

describe('what an Undo after a move counts as changed since (sc-3894)', () => {
  const speeches = { id: 'speeches', title: 'Speeches', from: 1155, to: 1065 };

  it('counts the moved item when no time changed', () => {
    expect(touchedBy({ id: 'lights', title: 'Lights down', changes: [], no: 1 }, 'lights')).toBe(
      'Lights down',
    );
  });

  it('counts the moved item when it kept its start and only others changed', () => {
    const move = { id: 'dinner', title: 'Dinner', changes: [speeches], no: 1 };
    expect(touchedBy(move, 'dinner')).toBe('Dinner');
    expect(touchedBy(move, 'speeches')).toBe('Speeches');
  });

  it('counts nothing else, and nothing once the toast has closed', () => {
    expect(touchedBy({ id: 'dinner', title: 'Dinner', changes: [speeches], no: 1 }, 'dance')).toBe(
      null,
    );
    expect(touchedBy(null, 'dinner')).toBe(null);
  });

  it('gives each move its own toast, even when no time changed', () => {
    const first = { id: 'lights', title: 'Lights down', changes: [], no: 1 };
    expect(moveKey(first)).not.toBe(moveKey({ ...first, no: 2 }));
    expect(moveKey(first)).not.toBe(moveKey({ ...first, id: 'sparklers' }));
  });
});

describe('the collisions a move previews (pm, 20 Dec)', () => {
  /** Speeches already runs 15 minutes into First dance's fixed 20:30. */
  const late = (): Slot[] => [
    slot('Dinner', h(19), 60),
    slot('Speeches', h(20), 45),
    slot('First dance', h(20, 30), 15, { fixed: true }),
    slot('Toasts', h(20, 45), 10),
    slot('Cake', h(20, 55), 15),
  ];

  it('leaves out a collision the track already has and the move does not lengthen', () => {
    const step = choose(
      late(),
      'Cake',
      { kind: 'after', id: 'First dance', title: 'First dance' },
      () => true,
    );

    expect(collisionsOf(late())).toHaveLength(1);
    expect(step).toMatchObject({ kind: 'changes', collisions: [] });
  });

  it('lists a collision the move makes longer', () => {
    const step = choose(late(), 'Cake', { kind: 'start' }, () => true);

    expect(step).toMatchObject({
      kind: 'changes',
      collisions: [{ before: 'Speeches', fixed: 'First dance', at: h(20, 30) }],
    });
  });

  it('leaves out an overrun as long as before when another item now precedes the fixed one', () => {
    const track = (): Slot[] => [
      slot('Dinner', h(19), 60),
      slot('Speeches', h(20), 45),
      slot('Toast', h(20, 30), null),
      slot('First dance', h(20, 30), 15, { fixed: true }),
      slot('Cake', h(20, 45), 15),
    ];

    expect(collisionsOf(track())).toEqual([
      { before: 'Toast', fixed: 'First dance', at: h(20, 30) },
    ]);
    expect(choose(track(), 'Toast', { kind: 'end' }, () => true)).toMatchObject({
      kind: 'changes',
      collisions: [],
    });
  });

  it('names the item that now precedes the fixed one when the move creates its overrun', () => {
    const step = choose(
      [
        slot('Dinner', h(19), 60),
        slot('Speeches', h(20), 20),
        slot('First dance', h(20, 30), 15, { fixed: true }),
        slot('Cake', h(20, 45), 15),
      ],
      'Cake',
      { kind: 'after', id: 'Speeches', title: 'Speeches' },
      () => true,
    );

    expect(step).toMatchObject({
      kind: 'changes',
      collisions: [{ before: 'Cake', fixed: 'First dance', at: h(20, 30) }],
    });
  });

  it('names Cake and First dance when Cake after Speeches lands on First dance’s fixed start', () => {
    const step = choose(
      [
        slot('Dinner', h(19), 60),
        slot('Speeches', h(20), 30),
        slot('First dance', h(20, 30), 15, { fixed: true }),
        slot('Cake', h(20, 45), 15),
      ],
      'Cake',
      { kind: 'after', id: 'Speeches', title: 'Speeches' },
      () => true,
    );

    expect(step).toMatchObject({
      kind: 'changes',
      collisions: [{ before: 'Cake', fixed: 'First dance', at: h(20, 30) }],
    });
  });

  it('names Dancing, not Speeches, when Speeches after Dancing lands past First dance’s fixed start', () => {
    const step = choose(
      [
        slot('Speeches', h(19, 15), 30),
        slot('First dance', h(20), 15, { fixed: true }),
        slot('Dancing', h(20, 15), 210),
      ],
      'Speeches',
      { kind: 'after', id: 'Dancing', title: 'Dancing' },
      () => true,
    );

    expect(step).toMatchObject({
      kind: 'changes',
      collisions: [{ before: 'Dancing', fixed: 'First dance', at: h(20) }],
    });
  });
});
