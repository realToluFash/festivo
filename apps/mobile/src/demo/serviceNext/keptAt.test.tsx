// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { type Animated } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Keeping, useKeptAt } from './keptAt.ts';

vi.mock('react-native', () => {
  type Sum = { now: () => number };
  const of = (one: Sum | number) => (typeof one === 'number' ? one : one.now());
  const sum = (now: () => number) => ({
    now,
    interpolate: () => sum(() => Math.min(1, Math.max(0, now()))),
  });
  class Value {
    private at: number;
    constructor(at: number) {
      this.at = at;
    }
    now = () => this.at;
    setValue = (at: number) => {
      this.at = at;
    };
  }

  return {
    Animated: {
      Value,
      subtract: (one: Sum | number, other: Sum) => sum(() => of(one) - of(other)),
      divide: (one: Sum, other: Sum) => sum(() => of(one) / of(other)),
      multiply: (one: Sum, other: Sum) => sum(() => of(one) * of(other)),
    },
  };
});

type Placed = ReturnType<typeof useKeptAt>;
let host: HTMLElement;
let root: Root;
let placed: Placed;
let y: Animated.Value;

function Lines({ keeping }: { keeping: Keeping | null }) {
  const at = useKeptAt(y, keeping);
  useLayoutEffect(() => {
    placed = at;
  });

  return null;
}

const draw = (keeping: Keeping | null) => act(() => root.render(<Lines {...{ keeping }} />));
const now = (one: unknown) => (one as { now: () => number }).now();
const down = (to: number) => {
  y.setValue(to);

  return now(placed.shift);
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { Animated: Moves } = await import('react-native');
  y = new Moves.Value(0);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('goes with the list from its edge, and no further than its card', () => {
  draw({ edge: 100, most: 60 });
  expect([40, 100, 130, 160, 400].map(down)).toEqual([0, 0, 30, 60, 60]);
  expect(now(placed.lifted)).toBe(1);
});

it('goes by where the card is now, with the rule the device already has', () => {
  draw({ edge: 100, most: 60 });
  const first = placed;
  expect(down(287)).toBe(60);
  draw({ edge: 287, most: 20 });
  expect(now(first.shift)).toBe(0);
  expect(placed).toBe(first);
  expect(down(300)).toBe(13);
});

it('leaves lines where they are that are not kept', () => {
  draw({ edge: 100, most: 60 });
  draw(null);
  expect(down(5000)).toBe(0);
  expect(now(placed.lifted)).toBe(0);
});
