import { beforeEach, describe, expect, it } from 'vitest';

import { type PressGuard, pressGuard } from './pressGuard.ts';

let now = 0;
let guard: PressGuard;
beforeEach(() => {
  now = 10_000;
  guard = pressGuard(() => now);
});
const tapped = () => {
  guard.down();
  guard.up();

  return guard.allows();
};

describe('a press where something has just changed', () => {
  it('counts from half a second after it', () => {
    guard.shut();
    now += 499;
    expect(tapped()).toBe(false);
    now += 1;
    expect(tapped()).toBe(true);
  });

  it('does not count when it began before, however late it is let go', () => {
    guard.down();
    now += 50;
    guard.shut();
    now += 9000;
    guard.up();

    expect(guard.allows()).toBe(false);
  });

  it('counts from a key or a screen reader, which have no finger, once the half second is over', () => {
    guard.shut();
    now += 499;
    expect(guard.allows()).toBe(false);
    now += 1;
    expect(guard.allows()).toBe(true);
  });

  it('does not hold a press to a mouse that left with its button down', () => {
    guard.down();
    guard.gone();
    guard.shut();
    now += 500;

    expect(guard.allows()).toBe(true);
  });
});
