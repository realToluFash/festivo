import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAboveFoot } from './aboveFoot.ts';

const FOOT_TOP = 480;

function Page() {
  const foot = useRef<HTMLDivElement>(null);
  const onFocus = useAboveFoot(foot);

  return (
    <section onFocus={onFocus}>
      <input type="checkbox" />
      <div ref={foot}>
        <button type="button">Add</button>
      </div>
    </section>
  );
}

function shown(position: 'sticky' | 'static', tickTop: number, byKeyboard = true) {
  const { container } = render(<Page />);
  const tick = container.querySelector('input')!;
  const add = container.querySelector('button')!;
  const foot = add.parentElement!;
  foot.style.position = position;
  foot.style.setProperty('--spaceSm', '8px');
  vi.spyOn(foot, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, FOOT_TOP, 320, 160));
  const bounds = vi
    .spyOn(tick, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, tickTop, 24, 24));
  for (const control of [tick, add])
    vi.spyOn(control, 'matches').mockImplementation(
      (selector) => selector === ':focus-visible' && byKeyboard,
    );

  return { tick, add, bounds };
}

describe('useAboveFoot', () => {
  let resized: () => void;
  const scroll = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function (onResize: () => void) {
        resized = onResize;

        return { observe: vi.fn(), disconnect: vi.fn() };
      }),
    );
    vi.stubGlobal('scrollBy', scroll);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    scroll.mockClear();
  });

  it('scrolls a control the keyboard reaches behind the foot to just above it', () => {
    shown('sticky', 500).tick.focus();

    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 52);
  });

  it.each([
    { name: 'a control already clear of the foot', at: shownAt('sticky', 400) },
    { name: 'a foot that is not sticky', at: shownAt('static', 500) },
    { name: 'a press', at: shownAt('sticky', 500, false) },
  ])('leaves the page where it is for $name', ({ at }) => {
    at().tick.focus();

    expect(scroll).not.toHaveBeenCalled();
  });

  it('leaves the page where it is for a control in the foot', () => {
    shown('sticky', 500).add.focus();

    expect(scroll).not.toHaveBeenCalled();
  });

  it('scrolls the focused control clear when the foot grows over it', () => {
    const { tick, bounds } = shown('sticky', 400);
    tick.focus();
    expect(scroll).not.toHaveBeenCalled();

    bounds.mockReturnValue(new DOMRect(0, 470, 24, 24));
    resized();

    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 22);
  });
});

function shownAt(...args: Parameters<typeof shown>) {
  return () => shown(...args);
}
