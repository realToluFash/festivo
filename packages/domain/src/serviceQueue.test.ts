import { describe, expect, it } from 'vitest';
import type { FloorRead, ServiceTableRead } from './serviceFloor.ts';
import type { NextOffer } from './serviceNext.ts';
import {
  type QueueBoardSection,
  type QueuePlaceRead,
  type SectionQueueRead,
  QUEUE_UNFOLLOWED,
  builtQueue,
  followQueue,
  inQueueOrder,
  onItLine,
  pickedAgain,
  queueFocusAfter,
  queueMoveDrawn,
  queueTags,
  queueUpNext,
  withNewerQueues,
  withSectionQueue,
} from './serviceQueue.ts';

function place(key: string, extra: Partial<QueuePlaceRead> = {}): QueuePlaceRead {
  return {
    key,
    kind: 'table',
    name: key,
    seats: [],
    seated: 8,
    offered: (extra.toServe ?? 0) > 0,
    toServe: 0,
    owed: 0,
    owedSince: null,
    served: false,
    trays: [],
    course: { due: 8, served: 0, choice: 0, onTray: 0, kitchen: 0 },
    flags: [],
    ...extra,
  };
}

function section(places: QueuePlaceRead[]): QueueBoardSection {
  return { id: 'B', name: 'Section B', version: 0, ordered: true, places, people: [] };
}

describe('the queue’s controls', () => {
  it('leaves Bring forward and Move up off the first, Move down off the last, and all three off one table', () => {
    expect(['forward', 'up', 'down'].map((m) => queueMoveDrawn(m as 'up', 0, 3))).toEqual([
      false,
      false,
      true,
    ]);
    expect(['forward', 'up', 'down'].map((m) => queueMoveDrawn(m as 'up', 1, 3))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['forward', 'up', 'down'].map((m) => queueMoveDrawn(m as 'up', 2, 3))).toEqual([
      true,
      true,
      false,
    ]);
    expect(['forward', 'up', 'down'].some((m) => queueMoveDrawn(m as 'up', 0, 1))).toBe(false);
  });

  it('keeps focus on the control pressed, else the table’s next control still drawn', () => {
    expect(queueFocusAfter('up', 1, 3)).toBe('up');
    expect(queueFocusAfter('forward', 0, 3)).toBe('down');
    expect(queueFocusAfter('down', 2, 3)).toBe('up');
  });
});

describe('the queue’s tags', () => {
  it('marks the first table with a guest to serve Up next, a tray’s table Now, and Served and Owed', () => {
    const places = [
      place('Table 4', { served: true }),
      place('Table 2', { toServe: 3 }),
      place('Table 10', { toServe: 2, trays: [{ id: 'k', name: 'Kunle Ajayi' }], owed: 1 }),
    ];
    const s = section(places);

    expect(queueUpNext(s)).toBe('Table 2');
    expect(places.map((one) => queueTags(s, one))).toEqual([
      [{ kind: 'served' }],
      [{ kind: 'next' }],
      [{ kind: 'tray', waiter: 'Kunle' }, { kind: 'owed' }],
    ]);
  });

  it('keeps Up next on a table whose only plate to take is one a guest took What’s ready, now on (sc-148469)', () => {
    const course = { due: 1, served: 0, choice: 1, onTray: 0, kitchen: 0 };
    const held = place('Table 1', { offered: false, course });
    const ready = place('Table 2', { offered: true, course });

    expect(queueUpNext(section([held, ready, place('Table 3', { toServe: 3 })]))).toBe('Table 2');
  });

  it('reads On it from the tray carried, else the section’s next table, else nobody left', () => {
    const s = section([place('Table 2', { toServe: 1 })]);
    const person = { id: 'p', name: 'Kunle Ajayi', user: 'u', tray: null };

    expect(onItLine(s, { ...person, tray: { table: 'Table 5', plates: 3 } })).toEqual({
      kind: 'serving',
      table: 'Table 5',
      plates: 3,
    });
    expect(onItLine(s, person)).toEqual({ kind: 'next', table: 'Table 2' });
    expect(onItLine(section([place('Table 2')]), person)).toEqual({ kind: 'none' });
  });

  it('keeps a person a name alone until the section’s first order, a tray from elsewhere and a section with no tables included (sc-215894)', () => {
    const person = { id: 'p', name: 'Kunle Ajayi', user: 'u', tray: null };
    const quiet = { ...section([place('Table 2')]), ordered: false };

    expect(onItLine(quiet, person)).toEqual({ kind: 'notYet' });
    expect(onItLine({ ...quiet, places: [] }, person)).toEqual({ kind: 'notYet' });
    expect(onItLine(quiet, { ...person, tray: { table: 'Table 9', plates: 2 } })).toEqual({
      kind: 'notYet',
    });
    expect(onItLine({ ...quiet, ordered: true }, person)).toEqual({ kind: 'none' });
  });

  it('names the oldest owed table first, then the queue’s order, while Up next keeps the queue’s order', () => {
    const owedAt = (owedSince: string) => ({ toServe: 1, owed: 1, owedSince });
    const s = section([
      place('Table 4', { toServe: 2 }),
      place('Table 10', owedAt('2026-12-09T22:20:00.000Z')),
      place('Table 2', owedAt('2026-12-09T22:16:00.000Z')),
    ]);
    const person = { id: 'p', name: 'Kunle Ajayi', user: 'u', tray: null };

    expect(onItLine(s, person)).toEqual({ kind: 'next', table: 'Table 2' });
    expect(queueUpNext(s)).toBe('Table 4');
  });
});

describe('Build the queue', () => {
  it('numbers each table tapped, closes up when one is taken out, and keeps the rest after as they are', () => {
    let picked = pickedAgain([], 'Table 10');
    picked = pickedAgain(picked, 'Table 4');
    picked = pickedAgain(picked, 'Table 2');
    picked = pickedAgain(picked, 'Table 4');

    expect(picked).toEqual(['Table 10', 'Table 2']);
    expect(builtQueue(['Table 2', 'Table 4', 'Table 7', 'Table 10'], picked)).toEqual([
      'Table 10',
      'Table 2',
      'Table 4',
      'Table 7',
    ]);
  });

  it('orders tables by the queue, any it doesn’t name after', () => {
    const tables = ['Table 2', 'Table 4', 'Table 9'].map((key) => ({ key }));
    const queue: SectionQueueRead = {
      section: { id: 'B', name: 'Section B' },
      places: ['Table 4', 'Table 2'],
      version: 1,
      changed: null,
    };

    expect(inQueueOrder(tables, queue).map((one) => one.key)).toEqual([
      'Table 4',
      'Table 2',
      'Table 9',
    ]);
  });
});

describe('the waiter is told when their next table changes', () => {
  const t = (key: string) => ({ key, name: key }) as ServiceTableRead;
  const offer = (key: string, owed = false) =>
    ({ table: t(key), courseId: 'main', plates: [{ owed }] }) as unknown as NextOffer;
  const read = (changed: SectionQueueRead['changed'], places = ['Table 2', 'Table 5']) =>
    ({
      you: 'u-kunle',
      queues: [{ section: { id: 'B', name: 'Section B' }, places, version: 1, changed }],
    }) as unknown as FloorRead;
  const byIfeoma = { by: { id: 'u-ifeoma', name: 'Ifeoma Nduka' }, at: '2027-03-06T20:41:00Z' };

  it('tells them who changed it and which table is next, and keeps Moved up by on it', () => {
    const first = followQueue(QUEUE_UNFOLLOWED, read(null), {
      tray: null,
      offer: offer('Table 2'),
    });
    expect(first.told).toBeNull();

    const moved = followQueue(first.follow, read(byIfeoma, ['Table 5', 'Table 2']), {
      tray: null,
      offer: offer('Table 5'),
    });
    expect(moved.told).toEqual({ by: 'Ifeoma Nduka', table: t('Table 5') });

    const again = followQueue(moved.follow, read(byIfeoma, ['Table 5', 'Table 2']), {
      tray: null,
      offer: offer('Table 5'),
    });
    expect([again.told, again.follow.moved?.by]).toEqual([null, 'Ifeoma Nduka']);

    const started = followQueue(again.follow, read(byIfeoma, ['Table 5', 'Table 2']), {
      tray: {} as never,
      offer: null,
    });
    expect(started.follow.moved).toBeNull();
  });

  it('says nothing when the next table stays, to the lead who made it, or for owed plates', () => {
    const first = followQueue(QUEUE_UNFOLLOWED, read(null), {
      tray: null,
      offer: offer('Table 2'),
    });

    expect(
      followQueue(first.follow, read(byIfeoma, ['Table 2', 'Table 5']), {
        tray: null,
        offer: offer('Table 2'),
      }).told,
    ).toBeNull();
    expect(
      followQueue(first.follow, read({ ...byIfeoma, by: { id: 'u-kunle', name: 'Kunle' } }), {
        tray: null,
        offer: offer('Table 5'),
      }).told,
    ).toBeNull();
    expect(
      followQueue(first.follow, read(byIfeoma), { tray: null, offer: offer('Table 5', true) }).told,
    ).toBeNull();
    expect(
      followQueue(first.follow, read(null), { tray: null, offer: offer('Table 5') }).told,
    ).toBeNull();
  });
});

describe('a lead’s change reaches Next before the next whole read', () => {
  const queue = (version: number, places: string[]): SectionQueueRead => ({
    section: { id: 'B', name: 'Section B' },
    places,
    version,
    changed: null,
  });
  const floor = (...queues: SectionQueueRead[]) => ({ queues }) as unknown as FloorRead;

  it('puts the announced queue in place of an older one', () => {
    const read = withSectionQueue(
      floor(queue(1, ['Table 2', 'Table 5'])),
      queue(2, ['Table 5', 'Table 2']),
    );

    expect(read.queues).toEqual([queue(2, ['Table 5', 'Table 2'])]);
  });

  it('keeps a queue already as new, and a read without queues, as they are', () => {
    const read = floor(queue(3, ['Table 2', 'Table 5']));

    expect(withSectionQueue(read, queue(2, ['Table 5', 'Table 2']))).toBe(read);
    const none = {} as FloorRead;
    expect(withSectionQueue(none, queue(2, []))).toBe(none);
  });

  it('keeps the announced queue when a read sent before it answers after it', () => {
    const seen = floor(queue(2, ['Table 5', 'Table 2']));

    expect(withNewerQueues(floor(queue(1, ['Table 2', 'Table 5'])), seen).queues).toEqual(
      seen.queues,
    );
    expect(
      withNewerQueues(floor(queue(3, ['Table 2', 'Table 5'])), seen).queues?.[0]?.version,
    ).toBe(3);
  });
});
