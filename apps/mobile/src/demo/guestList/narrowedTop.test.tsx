// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIELD_GAP, useNarrowedTop } from './narrowedTop.ts';

const world = vi.hoisted(() => ({
  os: 'ios',
  keys: null as number | null,
  rise: null as ((top: number | null) => void) | null,
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return world.os;
    },
  },
}));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  keyboardTopNow: () => world.keys,
  watchKeyboardTop: (_origin: unknown, changed: (top: number | null) => void) => {
    world.rise = changed;

    return () => {
      world.rise = null;
    };
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sent = vi.fn();
let root: Root;
let narrows = () => {};

/** A list scrolled to `offset`, its field standing `top` down the window. */
function draw(focused: boolean, top: number, offset: number, scrolls = true) {
  const list = { current: { scrollToOffset: sent } };
  const at = { current: offset };
  const field = {
    current: {
      isFocused: () => focused,
      measureInWindow: (told: (x: number, y: number, width: number, height: number) => void) =>
        told(24, top, 300, 48),
    },
  };
  function List() {
    narrows = useNarrowedTop(list, scrolls ? field : null, at);

    return null;
  }
  act(() => root.render(<List />));
}
const wentTo = () => sent.mock.calls.map(([to]) => (to as { offset: number }).offset);

beforeEach(() => {
  Object.assign(world, { os: 'ios', keys: null, rise: null });
  sent.mockClear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
});

describe('where a narrowed guest list goes (sc-190518)', () => {
  it.each([
    ['its top, where the field is above the keyboard', true, 545, 200, 120, 0],
    ['as near its top as keeps the field above it', true, 545, 700, 0, 700 + 48 + FIELD_GAP - 545],
    ['nowhere new, once it stands there', true, 545, 545 - 48 - FIELD_GAP, 211, 211],
    ['its top, with no keyboard up', true, null, 700, 300, 0],
    ['its top, with the field not typed in', false, 545, 700, 300, 0],
  ])('is %s', (_where, focused, keys, top, offset, to) => {
    world.keys = keys;
    draw(focused, top, offset);
    act(narrows);
    expect(wentTo()).toEqual([to]);
  });

  it('is its top from deep in the list, where the field does not scroll with it', () => {
    world.keys = 830;
    draw(true, 100, 5000, false);
    act(narrows);
    expect(wentTo()).toEqual([0]);
  });
});

describe('the field as the keyboard comes up on Android (sc-190518)', () => {
  const rises = (top: number) => {
    world.os = 'android';
    world.keys = 545;
    draw(true, top, 40);
    act(() => world.rise?.(545));
  };

  it('is brought above it', () => {
    rises(560);
    expect(wentTo()).toEqual([40 + 560 + 48 + FIELD_GAP - 545]);
  });

  it('stays where it is when it is clear of it', () => {
    rises(200);
    expect(wentTo()).toEqual([40]);
  });

  it('stays where it is when it does not scroll with the list', () => {
    world.os = 'android';
    world.keys = 545;
    draw(true, 560, 40, false);
    act(() => world.rise?.(545));
    expect(wentTo()).toEqual([]);
  });

  it('is left to iOS, which brings it up itself', () => {
    draw(true, 560, 40);
    expect(world.rise).toBeNull();
  });
});
