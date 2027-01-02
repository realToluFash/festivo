// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { FlatListInstance, ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Placing } from './GuestListPhone.tsx';
import { type Lands, type Reveals, useLanding } from './useLanding.ts';

const FRAME = { top: 60, tall: 607 };
const FOOT = 96;

/** A phone's list: its notice so far down the page, with the button ending so far down the notice. */
function listWith({ at, through }: { at: number; through: number }, offset = 0) {
  const page = { offset };
  const box = (top: () => number, tall: number) => ({
    current: {
      measureInWindow: (found: (x: number, y: number, wide: number, tall: number) => void) =>
        found(0, top(), 0, tall),
    } as unknown as ViewInstance,
  });
  const down = () => FRAME.top + at - page.offset;
  const list = {
    current: {
      scrollToOffset: ({ offset }: { offset: number }) => {
        page.offset = offset;
      },
    } as unknown as FlatListInstance,
  };
  const placing = {
    frame: box(() => FRAME.top, FRAME.tall),
    offset: {
      get current() {
        return page.offset;
      },
    },
    foot: FOOT,
    scrolls: { asked: () => undefined },
  } as unknown as Placing;

  return {
    page,
    list,
    placing,
    landing: { notice: box(down, 0), through: box(() => down() + through - 44, 44) },
  };
}

let root: Root;
let opened: { lands: Lands; reveals: Reveals; onTouched: () => void };

function Opened({
  of,
  covered,
  fades,
}: {
  of: ReturnType<typeof listWith>;
  covered: number;
  fades?: number;
}) {
  const landing = useLanding(of.list, of.placing, () => covered, fades);
  useEffect(() => {
    opened = landing;
  });

  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(where: { at: number; through: number }, covered = 0) {
  const made = listWith(where);
  const then = vi.fn();
  act(() => root.render(<Opened of={made} covered={covered} />));
  const stop = opened.lands(made.landing, then);

  return { ...made, then, stop };
}

describe('a list that opens on a notice', () => {
  it('stays at its top where the count and the button are in view there', () => {
    const { page, then } = open({ at: 320, through: 96 });
    vi.advanceTimersByTime(2000);

    expect(page.offset).toBe(0);
    expect(then).toHaveBeenCalledOnce();
  });

  it.each([
    ['its count is under the fold', { at: 737, through: 415 }, 0, 729],
    ['part of its button is behind the tabs', { at: 440, through: 96 }, 0, 432],
    ['the top of the list stays covered', { at: 480, through: 96 }, 72, 400],
  ] as const)('goes to it once where %s', (_name, where, covered, offset) => {
    const { page, then } = open(where, covered);
    vi.advanceTimersByTime(2000);
    expect([page.offset, then.mock.calls.length]).toEqual([offset, 1]);
    page.offset = 0;
    vi.advanceTimersByTime(5000);

    expect([page.offset, then.mock.calls.length]).toEqual([0, 1]);
  });

  it.each([
    ['somebody touches it', () => opened.onTouched()],
    ['it closes', (stop: () => void) => stop()],
  ] as const)('is left where it is once %s', (_name, happens) => {
    const { page, then, stop } = open({ at: 737, through: 415 });
    happens(stop);
    vi.advanceTimersByTime(2000);

    expect([page.offset, then.mock.calls.length]).toEqual([0, 0]);
  });
});

describe('a notice whose button the focus comes to (sc-217228)', () => {
  const FADE = 112;
  const reveal = (
    where: { at: number; through: number },
    { offset = 0, covered = 0, fades = 0 } = {},
  ) => {
    const made = listWith(where, offset);
    act(() => root.render(<Opened of={made} covered={covered} fades={fades} />));
    opened.onTouched();
    const stop = opened.reveals(made.landing);

    return { ...made, stop };
  };

  it.each([
    ['its button is in view already', { at: 300, through: 96 }, {}, 0],
    ['its button is under the tabs', { at: 440, through: 96 }, {}, 440 + 96 + 8 - (607 - FOOT)],
    ['its button is only under the fade', { at: 392, through: 96 }, { fades: FADE }, 1],
    ['its button is over the top', { at: 40, through: 96 }, { offset: 200 }, 32],
    [
      'the top of the list stays covered',
      { at: 300, through: 96 },
      { offset: 340, covered: 72 },
      220,
    ],
    [
      'it is taller than the list, with its button over the top',
      { at: 40, through: 700 },
      { offset: 800 },
      40 + 700 + 8 - (607 - FOOT),
    ],
  ] as const)(
    'is scrolled as far as that takes, and no further, where %s',
    (_name, where, at, to) => {
      const { page } = reveal(where, at);
      vi.advanceTimersByTime(2000);

      expect(page.offset).toBe(to);
    },
  );

  it('is left where it is once it has gone', () => {
    const { page, stop } = reveal({ at: 440, through: 96 });
    stop();
    vi.advanceTimersByTime(2000);

    expect(page.offset).toBe(0);
  });
});
