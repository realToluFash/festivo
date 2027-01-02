import { beforeEach, describe, expect, it, vi } from 'vitest';

const screen = vi.hoisted(() => ({
  size: { width: 390, height: 844 },
  listeners: new Set<() => void>(),
}));

vi.mock('react-native', () => ({
  Dimensions: {
    get: () => screen.size,
    addEventListener: (_: string, listener: () => void) => {
      screen.listeners.add(listener);
      return { remove: () => screen.listeners.delete(listener) };
    },
  },
}));

const { watchTurn } = await import('./turnWatch.ts');

function windowBecomes(width: number, height: number): void {
  screen.size = { width, height };
  screen.listeners.forEach((listener) => listener());
}

describe('watching for a turn (sc-154140)', () => {
  beforeEach(() => {
    screen.size = { width: 390, height: 844 };
    screen.listeners.clear();
  });

  it('calls once for the turn and once for the turn back', () => {
    const turned = vi.fn();
    watchTurn(turned);

    windowBecomes(844, 390);
    expect(turned).toHaveBeenCalledTimes(1);

    windowBecomes(390, 844);
    expect(turned).toHaveBeenCalledTimes(2);
  });

  it('leaves alone a change that keeps the width, before a turn and after it', () => {
    const turned = vi.fn();
    watchTurn(turned);

    windowBecomes(390, 844);
    windowBecomes(390, 500);
    expect(turned).not.toHaveBeenCalled();

    windowBecomes(844, 390);
    windowBecomes(844, 390);
    expect(turned).toHaveBeenCalledTimes(1);
  });

  it('stops once unsubscribed', () => {
    const turned = vi.fn();
    const stop = watchTurn(turned);

    stop();
    windowBecomes(844, 390);

    expect(turned).not.toHaveBeenCalled();
  });
});
