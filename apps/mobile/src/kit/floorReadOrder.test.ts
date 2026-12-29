import { describe, expect, it } from 'vitest';

import type { FloorRead, GuestRequestRead, SectionQueueRead } from '@soirely/domain';

import { type FloorSeen, floorReadOrder, floorSeenOrder } from './floorReadOrder.ts';

describe('floorReadOrder', () => {
  it('applies a read that nothing overtook', () => {
    const order = floorReadOrder();

    expect(order.settle(order.start())).toBe('apply');
  });

  it('keeps the requests a take answered with over a read sent before it', () => {
    const order = floorReadOrder();
    const before = order.start();
    order.wroteRequests();

    expect(order.settle(before)).toBe('keepRequests');
  });

  it('applies a read sent after the take', () => {
    const order = floorReadOrder();
    order.wroteRequests();

    expect(order.settle(order.start())).toBe('apply');
  });

  it('drops a read answered after a later one', () => {
    const order = floorReadOrder();
    const first = order.start();
    const second = order.start();
    order.settle(second);

    expect(order.settle(first)).toBe('drop');
  });
});

describe('floorSeenOrder', () => {
  const request = (takenBy: GuestRequestRead['takenBy']): GuestRequestRead => ({
    id: 'r1',
    table: 't1',
    seat: null,
    kind: 'table',
    words: '',
    openedAt: '2026-11-29T19:00:00Z',
    takenBy,
    takenAt: takenBy == null ? null : '2026-11-29T19:01:00Z',
    closed: null,
    canTake: takenBy == null,
    canDone: takenBy?.you === true,
    canDecline: takenBy?.you === true,
  });
  const floor = (requests: GuestRequestRead[]): FloorRead => ({
    event: 'e1',
    courses: [],
    yours: [],
    floorLead: null,
    requests,
    manage: false,
  });
  const shown = () => {
    let seen: FloorSeen = { kind: 'loading' };
    const order = floorSeenOrder((update) => {
      seen = update(seen);
    });

    return { order, seen: () => seen };
  };

  it('keeps a take when a read sent before it comes back after it', async () => {
    const { order, seen } = shown();
    await order.read(async () => floor([request(null)]));
    let answer: (read: FloorRead) => void = () => undefined;
    const stale = order.read(() => new Promise((resolve) => (answer = resolve)));
    const taken = [request({ name: 'Ana', you: true })];

    order.wroteRequests(taken);
    answer(floor([request(null)]));
    await stale;

    expect(seen()).toEqual({ kind: 'shown', floor: floor(taken) });
  });

  it('shows a read sent after the take', async () => {
    const { order, seen } = shown();
    await order.read(async () => floor([request(null)]));
    order.wroteRequests([request({ name: 'Ana', you: true })]);
    const later = [request({ name: 'Bo', you: false })];

    await order.read(async () => floor(later));

    expect(seen()).toEqual({ kind: 'shown', floor: floor(later) });
  });

  it('shows a lead’s announced queue at once, and a read sent before it does not put it back (sc-36033)', async () => {
    const queue = (version: number, places: string[]): SectionQueueRead => ({
      section: { id: 'A', name: 'Section A' },
      places,
      version,
      changed: null,
    });
    const withQueue = (one: SectionQueueRead): FloorRead => ({ ...floor([]), queues: [one] });
    const { order, seen } = shown();
    await order.read(async () => withQueue(queue(1, ['Table 1', 'Table 4'])));
    let answer: (read: FloorRead) => void = () => undefined;
    const stale = order.read(() => new Promise((resolve) => (answer = resolve)));

    order.queue(queue(2, ['Table 4', 'Table 1']));
    expect(seen()).toEqual({ kind: 'shown', floor: withQueue(queue(2, ['Table 4', 'Table 1'])) });

    answer(withQueue(queue(1, ['Table 1', 'Table 4'])));
    await stale;
    expect(seen()).toEqual({ kind: 'shown', floor: withQueue(queue(2, ['Table 4', 'Table 1'])) });
  });
});
