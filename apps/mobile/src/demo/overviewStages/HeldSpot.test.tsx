// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useEffect, useImperativeHandle, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HeldSpot, type Spot } from './HeldSpot.tsx';

interface Drawn {
  style?: unknown;
  children?: ReactNode;
  testID?: string;
  ref?: Ref<object>;
  onLayout?: () => void;
  onStartShouldSetResponderCapture?: (event: object) => boolean;
  onResponderGrant?: () => void;
  onResponderRelease?: () => void;
  onTouchStart?: (event: object) => void;
  onTouchEnd?: (event: object) => void;
  onTouchCancel?: (event: object) => void;
}

const RESUME = [64, 300, 100, 44] as const;
const drawn = vi.hoisted(() => ({ page: {} as Drawn, held: null as Drawn | null }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ ref, children, ...props }: Drawn) => {
    const held = props.testID != null;
    useImperativeHandle(ref, () => ({
      measureInWindow: (done: (...box: readonly number[]) => void) => done(...RESUME),
    }));
    useEffect(() => {
      if (!held) drawn.page = props;
      else drawn.held = props;

      return () => {
        if (held) drawn.held = null;
      };
    });

    return children;
  },
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../pressedRow.tsx', () => ({ isPressedRow: () => true }));

let root: Root;
let spot: Spot;
let box: readonly number[] = RESUME;
const button = {
  measureLayout: (_page: object, done: (...at: readonly number[]) => void) => done(...box),
};

function Page() {
  const spotRef = useRef<Spot>(null);
  const buttonRef = useRef(button as never);
  useEffect(() => {
    if (spotRef.current != null) spot = spotRef.current;
  });

  return <HeldSpot ref={spotRef} buttonRef={buttonRef} />;
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const isHeld = () => drawn.held != null;
const finger = (to: 'onTouchStart' | 'onTouchEnd' | 'onTouchCancel') =>
  act(() => drawn.held?.[to]?.({ nativeEvent: { changedTouches: [{}] } }));
const refuses = (...box: readonly number[]) =>
  drawn.page.onStartShouldSetResponderCapture?.({
    target: {
      tagName: 'View',
      parentElement: null,
      measureInWindow: (done: (...at: readonly number[]) => void) => done(...box),
    },
    currentTarget: null,
  });
const COMING = [20, 290, 180, 78];
const NO_REPLY = [200, 290, 180, 78];

beforeEach(() => {
  box = RESUME;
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
    act(() => spot.hold());
    await wait(5000);

    expect(isHeld()).toBe(true);
    expect(drawn.held?.style).toContainEqual({ left: 64, top: 300, width: 100, height: 44 });
  });

  it('goes with Resume where the page moves before the answer', () => {
    act(() => spot.hold());
    box = [64, 340, 100, 44];
    act(() => drawn.page.onLayout?.());

    expect(drawn.held?.style).toContainEqual({ left: 64, top: 340, width: 100, height: 44 });
  });

  it('takes a press again 700 ms after the change where nothing touches it', async () => {
    act(() => spot.hold());
    act(() => spot.giveWay());
    await wait(699);
    expect(isHeld()).toBe(true);

    await wait(1);
    expect(isHeld()).toBe(false);
  });

  it('waits for a finger held across the change, and 700 ms from its lifting', async () => {
    act(() => spot.hold());
    finger('onTouchStart');
    act(() => spot.giveWay());
    await wait(3000);
    expect(isHeld()).toBe(true);

    finger('onTouchEnd');
    await wait(699);
    expect(isHeld()).toBe(true);
    await wait(1);
    expect(isHeld()).toBe(false);
  });

  it('waits again after each repeated tap, and after one that became a scroll', async () => {
    act(() => spot.hold());
    act(() => spot.giveWay());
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
    act(() => spot.hold());
    expect(refuses(...COMING)).toBe(false);

    act(() => spot.giveWay());
    expect([refuses(...COMING), refuses(...NO_REPLY)]).toEqual([true, false]);

    act(() => drawn.page.onResponderGrant?.());
    await wait(2000);
    act(() => drawn.page.onResponderRelease?.());
    await wait(699);
    expect(refuses(...COMING)).toBe(true);
    await wait(1);
    expect(refuses(...COMING)).toBe(false);
  });

  it('gives Resume back at once where it did not land', () => {
    act(() => spot.hold());
    finger('onTouchStart');
    act(() => spot.drop());

    expect(isHeld()).toBe(false);
  });
});
