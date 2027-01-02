// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { RootBack } from './RootBack.tsx';

const app = vi.hoisted(() => ({
  swipes: { page: true, demo: true },
  pressed: [] as (() => boolean)[],
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  const of = (stack: 'page' | 'demo') => ({
    setOptions: ({ gestureEnabled }: { gestureEnabled: boolean }) => {
      app.swipes[stack] = gestureEnabled;
    },
  });
  const navigation = { ...of('page'), getParent: () => of('demo') };

  return { useFocusEffect: useEffect, useNavigation: () => navigation };
});
vi.mock('react-native', () => ({
  Animated: { Value: class {} },
  BackHandler: {
    addEventListener: (_: string, pressed: () => boolean) => {
      app.pressed.push(pressed);

      return { remove: () => void app.pressed.splice(app.pressed.indexOf(pressed), 1) };
    },
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ testID }: { testID?: string }) => <i data-testid={testID} />,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 390 }) }));

let host: HTMLDivElement;
let root: Root;
const onBack = vi.fn();
const draw = (active?: boolean) =>
  act(() => root.render(<RootBack {...(active == null ? {} : { active })} onBack={onBack} />));
const strip = () => host.querySelector('[data-testid="demo.rootBack.edge"]');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  app.swipes = { page: true, demo: true };
  app.pressed = [];
  onBack.mockReset();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => vi.unstubAllGlobals());

it('takes the swipe and Android’s Back from the page and the demo, and gives both back (sc-190507)', () => {
  draw();
  expect(app.swipes).toEqual({ page: false, demo: false });
  expect(strip()).not.toBeNull();
  app.pressed.at(-1)?.();
  expect(onBack).toHaveBeenCalledOnce();

  act(() => root.unmount());
  expect(app.swipes).toEqual({ page: true, demo: true });
  expect(app.pressed).toEqual([]);
});

it('keeps iOS’s swipe from closing the demo under a page that closes itself (sc-190507)', () => {
  draw();
  draw(false);

  expect(app.swipes).toEqual({ page: false, demo: false });
  expect(strip()).toBeNull();
  expect(app.pressed).toEqual([]);
  act(() => root.unmount());
});
