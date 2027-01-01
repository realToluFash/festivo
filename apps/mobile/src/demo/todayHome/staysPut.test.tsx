// @vitest-environment jsdom
import { act, useLayoutEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { homeSpot, movedBy, useStaysPut } from './staysPut.ts';

vi.mock('react-native', () => ({}));

const PAGE = 100;

const page = { y: 0, tops: {} as Record<string, number>, went: [] as number[] };

const nodeOf = (name: string) =>
  ({
    measureInWindow: (measured: (...at: number[]) => void) =>
      measured(
        0,
        name === 'page' ? PAGE : PAGE + (page.tops[name] ?? 0) - page.y,
        320,
        name in page.tops || name === 'page' ? 40 : 0,
      ),
  }) as unknown as ViewInstance;

const box = document.createElement('div');
let root: Root;
const held = { before: () => undefined as void };
const at = {
  get current() {
    return page.y;
  },
};

function Page({ covered }: { covered: number }) {
  const before = useStaysPut({
    nodes: new Map(['side.a', 'c', 'b', 'a'].map((name) => [name, nodeOf(name)])),
    frame: useRef(nodeOf('page')),
    at,
    covered: () => covered,
    scrolls: (key) => !key.startsWith('side.'),
    scrollTo: (y) => page.went.push(y),
  });
  useLayoutEffect(() => {
    held.before = before;
  });

  return null;
}

function changes(tops: Record<string, number>, covered = 0) {
  act(() => root.render(<Page covered={covered} />));
  held.before();
  page.tops = { 'side.a': 310, ...tops };
  act(() => root.render(<Page covered={covered} />));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(page, { y: 300, tops: { 'side.a': 310, a: 200, b: 320, c: 500 }, went: [] });
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('how far the page has moved under what is read (sc-203809)', () => {
  it('goes by the first thing in sight that is still there', () => {
    const now: Record<string, number> = { b: 90, c: 400 };

    expect(
      movedBy(
        [
          { key: 'a', top: 10 },
          { key: 'b', top: 50 },
        ],
        (key) => now[key] ?? null,
      ),
    ).toBe(40);
    expect(movedBy([{ key: 'a', top: 10 }], (key) => now[key] ?? null)).toBe(0);
    expect(movedBy([{ key: 'b', top: 89.5 }], (key) => now[key] ?? null)).toBe(0);
  });
});

describe('the page as it changes by itself (sc-203809)', () => {
  it('scrolls on by what came in above', () => {
    changes({ a: 260, b: 380, c: 560 });
    expect(page.went).toEqual([360]);
  });

  it('scrolls back by what went', () => {
    changes({ a: 120, b: 240, c: 420 });
    expect(page.went).toEqual([220]);
  });

  it('goes by the first in sight, whatever else came in under it', () => {
    changes({ a: 200, b: 340, c: 700 });
    expect(page.went).toEqual([320]);
  });

  it('goes by the next thing where the first in sight went', () => {
    changes({ a: 200, c: 380 });
    expect(page.went).toEqual([180]);
  });

  it('takes no notice of what stands behind the folded line', () => {
    changes({ a: 200, b: 320, c: 440 }, 58);
    expect(page.went).toEqual([240]);
  });

  it('stays at its top, and where nothing moved', () => {
    changes({ ...page.tops });
    page.y = 0;
    changes({ a: 260, b: 380, c: 560 });
    expect(page.went).toEqual([]);
  });

  it('is left alone by a drawing that nothing announced', () => {
    act(() => root.render(<Page covered={0} />));
    page.tops = { a: 260, b: 380, c: 560 };
    act(() => root.render(<Page covered={0} />));
    expect(page.went).toEqual([]);
  });
});

describe('an iPad that is turned (sc-203809)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const turned = (y: number) => {
    const spot = homeSpot();
    const went: number[] = [];
    spot.moves((to) => went.push(to));
    spot.coverEnds(300);
    spot.laidOut(800, 600);
    spot.grew(800, 2000);
    spot.scrolled(y, 800);
    spot.coverEnds(240);
    spot.laidOut(1100, 500);
    vi.advanceTimersByTime(400);

    return went;
  };

  it('shows the same cards under a cover of another height', () => {
    expect(turned(420)).toEqual([360]);
  });

  it('stays as far down a cover that is still in sight', () => {
    expect(turned(120)).toEqual([120]);
  });
});
