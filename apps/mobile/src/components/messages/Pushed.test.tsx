// @vitest-environment jsdom
import { act, type ReactNode, useContext } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Pushed } from './Pushed.tsx';
import { PushFinished } from './pushFinished.ts';

const motion = vi.hoisted(() => {
  class Value {
    constructor(public current: number) {}

    setValue(next: number) {
      this.current = next;
    }
  }

  return {
    Value,
    read: vi.fn<() => Promise<boolean>>(),
    listen: vi.fn<(event: string, change: (enabled: boolean) => void) => { remove: () => void }>(),
    view: vi.fn<
      (props: {
        children: ReactNode;
        onLayout?: () => void;
        style: [unknown, { opacity: Value; transform: [{ translateX: Value }] }];
      }) => ReactNode
    >(),
    start: vi.fn<(done: (result: { finished: boolean }) => void) => void>(),
    stop: vi.fn(),
    timing: vi.fn<(value: Value, config: { duration: number }) => void>(),
  };
});

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    addEventListener: motion.listen,
    isReduceMotionEnabled: motion.read,
  },
  Animated: {
    Value: motion.Value,
    View: motion.view,
    timing: (value: InstanceType<typeof motion.Value>, config: { duration: number }) => {
      motion.timing(value, config);
      return { start: motion.start, stop: motion.stop };
    },
  },
  Easing: { out: () => undefined },
  StyleSheet: { create: <T,>(styles: T) => styles },
  useWindowDimensions: () => ({ width: 390 }),
}));

let root: Root;
let container: HTMLDivElement;

function Conversation() {
  return <div>{useContext(PushFinished) ? 'arrived' : 'arriving'}</div>;
}

function open() {
  act(() =>
    root.render(
      <Pushed>
        <Conversation />
      </Pushed>,
    ),
  );
}

function translation() {
  return motion.view.mock.lastCall?.[0].style[1].transform[0].translateX.current;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  motion.listen.mockReturnValue({ remove: vi.fn() });
  motion.view.mockImplementation(({ children }) => children);
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('waits for the first native read and fades in at zero translation with reduced motion', async () => {
  const setting = Promise.withResolvers<boolean>();
  motion.read.mockReturnValue(setting.promise);

  open();
  expect(motion.timing).not.toHaveBeenCalled();
  expect(container.textContent).toBe('');

  await act(() => setting.resolve(true));
  expect(translation()).toBe(0);
  expect(motion.timing).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ current: 0 }),
    expect.objectContaining({ duration: 150, toValue: 1 }),
  );
  expect(container.textContent).toBe('arriving');

  act(() => motion.start.mock.lastCall?.[0]({ finished: true }));
  expect(container.textContent).toBe('arrived');
});

it('slides from the full width and clears the offset if reduced motion turns on during arrival', async () => {
  motion.read.mockResolvedValue(false);

  open();
  await act(() => Promise.resolve());
  expect(translation()).toBe(390);
  expect(motion.timing).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ current: 390 }),
    expect.objectContaining({ duration: 300, toValue: 0 }),
  );

  act(() => motion.listen.mock.lastCall?.[1](true));
  expect(motion.stop).toHaveBeenCalledOnce();
  expect(translation()).toBe(0);
  expect(container.textContent).toBe('arriving');

  act(() => motion.start.mock.lastCall?.[0]({ finished: true }));
  expect(container.textContent).toBe('arrived');
});

it('keeps a change event that arrives before the initial native read resolves', async () => {
  const setting = Promise.withResolvers<boolean>();
  motion.read.mockReturnValue(setting.promise);

  open();
  act(() => motion.listen.mock.lastCall?.[1](true));
  await act(() => setting.resolve(false));

  expect(translation()).toBe(0);
  expect(motion.timing).toHaveBeenCalledTimes(1);
});

it('stands in place at once, before the motion setting is read, and says when it is drawn', async () => {
  const setting = Promise.withResolvers<boolean>();
  motion.read.mockReturnValue(setting.promise);
  const drawn = vi.fn();
  const show = (inPlace: boolean) =>
    act(() =>
      root.render(
        <Pushed inPlace={inPlace} onDrawn={drawn}>
          <Conversation />
        </Pushed>,
      ),
    );

  show(true);
  expect(container.textContent).toBe('arrived');
  expect(translation()).toBe(0);
  expect(motion.view.mock.lastCall?.[0].style[1].opacity.current).toBe(1);
  expect(drawn).not.toHaveBeenCalled();

  motion.view.mock.lastCall?.[0].onLayout?.();
  expect(drawn).toHaveBeenCalledOnce();

  show(false);
  await act(() => setting.resolve(false));
  expect(container.textContent).toBe('arrived');
  expect(translation()).toBe(0);
  expect(motion.timing).not.toHaveBeenCalled();
});
