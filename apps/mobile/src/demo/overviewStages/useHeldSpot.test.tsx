// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useHeldSpot } from './useHeldSpot.tsx';

type Handler = (event: object) => unknown;
interface Drawn {
  props: Record<string, Handler>;
}

const RESUME = [64, 300, 100, 44] as const;
const drawn = vi.hoisted(() => ({ held: null as unknown, box: null as unknown }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ ref, style, children, ...props }: Record<string, unknown>) => {
    useImperativeHandle(ref as Ref<object>, () => ({
      measureInWindow: (done: (...box: readonly number[]) => void) => done(...RESUME),
    }));
    drawn.held = { props };
    drawn.box = (style as unknown[])[1];

    return children as ReactNode;
  },
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../pressedRow.tsx', () => ({ isPressedRow: () => true }));

let root: Root;
let now: ReturnType<typeof useHeldSpot>;

function Page() {
  now = useHeldSpot();
  const sized = useRef(false);
  if (!sized.current) {
    sized.current = true;
    now.page.current = {} as never;
    now.button.current = {
      measureLayout: (_page: object, done: (...box: readonly number[]) => void) => done(...RESUME),
    } as never;
  }

  return now.held;
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const isHeld = () => now.held !== false;
const finger = (to: 'onTouchStart' | 'onTouchEnd' | 'onTouchCancel') =>
  act(() => (drawn.held as Drawn).props[to]?.({ nativeEvent: { changedTouches: [{}] } }));
const refuses = (...box: readonly number[]) =>
  now.around.onStartShouldSetResponderCapture?.({
    target: {
      tagName: 'View',
      parentElement: null,
      measureInWindow: (done: (...at: readonly number[]) => void) => done(...box),
    },
    currentTarget: null,
  } as never);
const COMING = [20, 290, 180, 78];
const NO_REPLY = [200, 290, 180, 78];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('where Resume was (sc-204075, 344, 346, 348, 349)', () => {
  it('is held from the press for as long as the answer takes', async () => {
    act(() => now.spot.hold());
    await wait(5000);

    expect(isHeld()).toBe(true);
    expect(drawn.box).toEqual({ left: 64, top: 300, width: 100, height: 44 });
  });

  it('takes a press again 700 ms after the change where nothing touches it', async () => {
    act(() => now.spot.hold());
    act(() => now.spot.giveWay());
    await wait(699);
    expect(isHeld()).toBe(true);

    await wait(1);
    expect(isHeld()).toBe(false);
  });

  it('waits for a finger held across the change, and 700 ms from its lifting', async () => {
    act(() => now.spot.hold());
    finger('onTouchStart');
    act(() => now.spot.giveWay());
    await wait(3000);
    expect(isHeld()).toBe(true);

    finger('onTouchEnd');
    await wait(699);
    expect(isHeld()).toBe(true);
    await wait(1);
    expect(isHeld()).toBe(false);
  });

  it('waits again after each repeated tap, and after one that became a scroll', async () => {
    act(() => now.spot.hold());
    act(() => now.spot.giveWay());
    for (const ends of ['onTouchEnd', 'onTouchEnd', 'onTouchCancel'] as const) {
      await wait(600);
      finger('onTouchStart');
      finger(ends);
    }
    await wait(699);
    expect(isHeld()).toBe(true);
    await wait(1);
    expect(isHeld()).toBe(false);
  });

  it('refuses the rest of the figure that rose there, and nothing beside it', async () => {
    act(() => now.spot.hold());
    expect(refuses(...COMING)).toBe(false);

    act(() => now.spot.giveWay());
    expect([refuses(...COMING), refuses(...NO_REPLY)]).toEqual([true, false]);

    act(() => now.around.onResponderGrant?.({} as never));
    await wait(2000);
    act(() => now.around.onResponderRelease?.({} as never));
    await wait(699);
    expect(refuses(...COMING)).toBe(true);
    await wait(1);
    expect(refuses(...COMING)).toBe(false);
  });

  it('gives Resume back at once where it did not land', () => {
    act(() => now.spot.hold());
    finger('onTouchStart');
    act(() => now.spot.drop());

    expect(isHeld()).toBe(false);
  });
});
