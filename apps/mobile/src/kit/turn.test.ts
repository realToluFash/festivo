import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETTLED_MS } from './keyboard.ts';
import { backAfterDip, restAfterTurn } from './turn.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the event step rests again once a turn has settled (sc-154140)', () => {
  it('leaves the scroll alone while nothing has turned', async () => {
    const rest = vi.fn(async () => true);
    const turn = restAfterTurn(rest);
    turn.moved();
    await vi.advanceTimersByTimeAsync(SETTLED_MS * 2);
    expect(rest).not.toHaveBeenCalled();
  });

  it('rests once, after the last move the turn made', async () => {
    const rest = vi.fn(async () => true);
    const turn = restAfterTurn(rest);
    turn.turned();
    await vi.advanceTimersByTimeAsync(SETTLED_MS - 1);
    turn.moved();
    await vi.advanceTimersByTimeAsync(SETTLED_MS - 1);
    expect(rest).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(rest).toHaveBeenCalledTimes(1);
    turn.moved();
    await vi.advanceTimersByTimeAsync(SETTLED_MS);
    expect(rest).toHaveBeenCalledTimes(1);
  });

  it('rests as the keys return, where they were down when the turn settled', async () => {
    const rest = vi.fn(async () => true).mockResolvedValueOnce(false);
    const turn = restAfterTurn(rest);
    turn.turned();
    await vi.advanceTimersByTimeAsync(SETTLED_MS);
    turn.moved();
    await vi.advanceTimersByTimeAsync(SETTLED_MS);
    expect(rest).toHaveBeenCalledTimes(2);
  });

  it('rests nothing once the step has gone', async () => {
    const rest = vi.fn(async () => true);
    const turn = restAfterTurn(rest);
    turn.turned();
    turn.cancel();
    await vi.advanceTimersByTimeAsync(SETTLED_MS);
    expect(rest).not.toHaveBeenCalled();
  });
});

describe('the keys going down for a moment', () => {
  function dipping() {
    const scroll = { y: 400 };
    const back = vi.fn();

    return { scroll, back, dip: backAfterDip(() => scroll.y, back) };
  }

  it('takes the scroll back to where it sat (sc-99215)', () => {
    const { scroll, back, dip } = dipping();
    dip.hidden();
    scroll.y = 250;
    dip.shown();
    vi.advanceTimersByTime(SETTLED_MS);
    expect(back).toHaveBeenCalledExactlyOnceWith(400);
  });

  it('forgets it once the keys have stayed down for a settle', () => {
    const { scroll, back, dip } = dipping();
    dip.hidden();
    vi.advanceTimersByTime(SETTLED_MS);
    scroll.y = 250;
    dip.shown();
    vi.advanceTimersByTime(SETTLED_MS);
    expect(back).not.toHaveBeenCalled();
  });

  it('never undoes a lift that has since gone further', () => {
    const { scroll, back, dip } = dipping();
    dip.hidden();
    scroll.y = 450;
    dip.shown();
    vi.advanceTimersByTime(SETTLED_MS);
    expect(back).not.toHaveBeenCalled();
  });

  it.each([
    ['before', ['turned', 'hidden', 'shown']],
    ['between', ['hidden', 'turned', 'shown']],
    ['after', ['hidden', 'shown', 'turned']],
  ] as const)(
    'leaves the lift where a turn is heard %s the keys move (sc-154140)',
    (_when, order) => {
      const { scroll, back, dip } = dipping();
      order.forEach((heard) => dip[heard]());
      scroll.y = 250;
      vi.advanceTimersByTime(SETTLED_MS * 2);
      expect(back).not.toHaveBeenCalled();
    },
  );

  it('takes the scroll back again once the turn is over', () => {
    const { scroll, back, dip } = dipping();
    dip.turned();
    vi.advanceTimersByTime(SETTLED_MS);
    dip.hidden();
    scroll.y = 250;
    dip.shown();
    vi.advanceTimersByTime(SETTLED_MS);
    expect(back).toHaveBeenCalledExactlyOnceWith(400);
  });
});
