// @vitest-environment jsdom
import { forgetCountdowns } from '@soirely/domain';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Platform: { OS: 'ios' },
}));
vi.mock('../screenReaderFocus.ts', () => ({ screenReaderHolds: () => Promise.resolve(false) }));
vi.mock('../screenReaderNow.ts', () => ({ screenReaderNow: () => null }));

const { CountedRow } = await import('./CountedRow.tsx');

const NOW = new Date('2026-12-12T09:00:00Z');

/** A screen holding one list row, and what each was drawn with. */
function draw(state: 'countdown' | 'sent') {
  const screen = vi.fn();
  const row = vi.fn();
  const message = { id: 'm_1', state, sendsAt: '2026-12-12T09:00:10Z', countdownShownAt: null };
  const Screen = () => {
    screen();

    // eslint-disable-next-line react/no-children-prop -- children is a function, which createElement's types refuse as an argument
    return createElement(CountedRow, {
      message,
      children: (counting) => {
        row(counting);

        return null;
      },
    });
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(createElement(Screen)));

  return { screen, row, stop: () => act(() => root.unmount()) };
}

describe('a message’s list row in its ten seconds (qa4 #155476 on sc-134137)', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    forgetCountdowns();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('counts down to Sending… without the screen being drawn again', () => {
    const { screen, row, stop } = draw('countdown');
    expect(row).toHaveBeenLastCalledWith({ sending: false, count: 10 });

    for (let left = 9; left > 0; left -= 1) {
      act(() => vi.advanceTimersByTime(1000));
      expect(row).toHaveBeenLastCalledWith({ sending: false, count: left });
    }
    act(() => vi.advanceTimersByTime(1000));

    expect(row).toHaveBeenLastCalledWith({ sending: true });
    expect(screen).toHaveBeenCalledTimes(1);
    stop();
  });

  it('is not drawn again once it has gone', () => {
    const { row, stop } = draw('sent');
    act(() => vi.advanceTimersByTime(20_000));

    expect(row.mock.calls).toEqual([[null]]);
    stop();
  });
});
