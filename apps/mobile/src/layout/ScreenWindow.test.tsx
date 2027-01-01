// @vitest-environment jsdom
import { act, type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ScreenWindow } from './ScreenWindow.tsx';
import { useLayout } from './useLayout.ts';

const device = vi.hoisted(() => {
  const upright = { width: 411, height: 914, scale: 1, fontScale: 1 };
  const listeners = new Set<() => void>();

  return {
    upright,
    size: upright,
    stack: { index: 0, routes: [] as { key: string; name: string }[] },
    watch: (heard: () => void) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    turn(width: number, height: number) {
      this.size = { ...upright, width, height };
      listeners.forEach((heard) => heard());
    },
  };
});

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ style, children }: { style: unknown; children: ReactNode }) => (
    <div data-style={JSON.stringify(Object.assign({}, ...[style].flat()))}>{children}</div>
  ),
  useWindowDimensions: () => useSyncExternalStore(device.watch, () => device.size),
}));
vi.mock('react-native-safe-area-context', async () => {
  const { createContext, useContext } = await import('react');
  const SafeAreaFrameContext = createContext<unknown>(null);
  const SafeAreaInsetsContext = createContext<unknown>(null);

  return {
    SafeAreaFrameContext,
    SafeAreaInsetsContext,
    useSafeAreaFrame: () => useContext(SafeAreaFrameContext),
    useSafeAreaInsets: () => useContext(SafeAreaInsetsContext),
  };
});
vi.mock('expo-router/react-navigation', () => ({
  useNavigationState: (select: (state: unknown) => unknown) => select(device.stack),
}));

const draws = vi.fn();
const mounts = vi.fn();
const upright = { flex: 1, minWidth: 411, maxWidth: 411 };
const turned = { flex: 1, minWidth: 914, maxWidth: 914 };
const held = { ...upright, minHeight: 914, maxHeight: 914 };
let host: HTMLElement;
let root: Root;

function Page({ name }: { name: string }) {
  const { width } = useLayout();
  draws(name, width);
  useEffect(() => mounts(name), [name]);

  return <p id={name}>{width}</p>;
}

const pages = new Map<string, ReactNode>();
function page(name: string): ReactNode {
  if (!pages.has(name)) pages.set(name, <Page name={name} />);

  return pages.get(name);
}

// One object per frame, as the provider keeps its own until the frame changes.
type Frame = { x: number; y: number; width: number; height: number };
const frames = new Map<string, Frame>();
function frameAt(width: number, height: number): Frame {
  const key = `${width}x${height}`;
  const frame = frames.get(key) ?? { x: 0, y: 0, width, height };
  frames.set(key, frame);

  return frame;
}

function show(names: string[], frame: { width: number; height: number } = device.size) {
  const { width, height } = frame;
  const routes = names.map((name) => ({ key: name, name }));
  device.stack = { index: names.length - 1, routes };
  root.render(
    <SafeAreaFrameContext value={frameAt(width, height)}>
      <SafeAreaInsetsContext
        value={{ top: 24, bottom: 24, left: width > height ? 52 : 0, right: 0 }}
      >
        {routes.map(({ key }) => (
          <ScreenWindow key={key} routeKey={key}>
            {page(key)}
          </ScreenWindow>
        ))}
      </SafeAreaInsetsContext>
    </SafeAreaFrameContext>,
  );
}

function turn(names: string[], width: number, height: number) {
  act(() => {
    device.turn(width, height);
    show(names);
  });
}

const styleOf = (name: string) =>
  JSON.parse(host.querySelector(`#${name}`)?.parentElement?.dataset.style ?? '{}');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.size = device.upright;
  pages.clear();
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('turns only the screen in front, and leaves the covered ones at their size', () => {
  const names = ['today', 'events', 'calendar', 'settings'];
  act(() => show(names));
  draws.mockClear();
  turn(names, 914, 411);

  expect(new Set(draws.mock.calls.map(([name]) => name as string))).toEqual(new Set(['settings']));
  expect(host.querySelector('#settings')?.textContent).toBe('914');
  expect(styleOf('settings')).toEqual(turned);
  expect(styleOf('today')).toEqual(held);
});

it('gives an uncovered screen the new window as it comes back, without mounting it again', () => {
  act(() => show(['today', 'events']));
  turn(['today', 'events'], 914, 411);
  draws.mockClear();
  act(() => show(['today']));

  expect(draws.mock.calls.every(([, width]) => width === 914)).toBe(true);
  expect(host.querySelector('#today')?.textContent).toBe('914');
  expect(styleOf('today')).toEqual(turned);
  expect(mounts.mock.calls).toEqual([['today'], ['events']]);
});

it('turns the page seen behind a reminder', () => {
  act(() => show(['today', 'due/[reminderId]']));
  turn(['today', 'due/[reminderId]'], 914, 411);

  expect(host.querySelector('#today')?.textContent).toBe('914');
});

it('holds nothing on a tablet', () => {
  device.size = { ...device.upright, width: 800, height: 1280 };
  act(() => show(['today', 'events']));
  turn(['today', 'events'], 1280, 800);

  expect(host.querySelector('#today')?.textContent).toBe('1280');
  expect(styleOf('today')).toEqual({ flex: 1 });
});

it('draws a turn once, when the margins arrive after the window size', () => {
  act(() => show(['today']));
  draws.mockClear();
  act(() => device.turn(867, 411));
  expect(draws).not.toHaveBeenCalled();
  expect(styleOf('today')).toEqual(upright);

  act(() => show(['today'], { width: 914, height: 411 }));
  expect(draws.mock.calls).toEqual([['today', 867]]);
  expect(styleOf('today')).toEqual(turned);
});

it('draws at once when the frame arrives before the window size', () => {
  act(() => show(['today']));
  draws.mockClear();
  act(() => show(['today'], { width: 914, height: 411 }));
  expect(draws).toHaveBeenCalledTimes(1);

  draws.mockClear();
  act(() => device.turn(867, 411));

  expect(draws.mock.calls).toEqual([['today', 867]]);
});

it('takes a new size that is not a turn at once', () => {
  act(() => show(['today']));
  act(() => device.turn(411, 600));

  expect(draws).toHaveBeenLastCalledWith('today', 411);
  expect(draws).toHaveBeenCalledTimes(2);
});
