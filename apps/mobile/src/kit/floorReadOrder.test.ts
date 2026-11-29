import { describe, expect, it } from 'vitest';

import { floorReadOrder } from './floorReadOrder.ts';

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
