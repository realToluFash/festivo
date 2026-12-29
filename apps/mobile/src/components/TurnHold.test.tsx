import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

import { TurnHold } from './TurnHold.tsx';

const native = vi.hoisted(() => ({
  linked: true,
  frame: { x: 0, y: 0, width: 411, height: 914 },
  insets: { top: 24, bottom: 24, left: 0, right: 0 },
  pages: [] as unknown[],
}));

vi.mock('../../modules/turn-hold/index.ts', () => ({
  get TurnHoldView() {
    return native.linked
      ? ({ page }: { page: unknown }) => {
          native.pages.push(page);
          return null;
        }
      : null;
  },
}));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ ...native.frame, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => native.frame,
  useSafeAreaInsets: () => native.insets,
}));

beforeEach(() => {
  native.linked = true;
  native.pages = [];
  native.frame = { x: 0, y: 0, width: 411, height: 914 };
  native.insets = { top: 24, bottom: 24, left: 0, right: 0 };
});

it('reports the sides the page is laid out for, each way up', () => {
  renderToStaticMarkup(<TurnHold />);
  native.frame = { x: 0, y: 0, width: 914, height: 411 };
  native.insets = { top: 24, bottom: 24, left: 52, right: 48 };
  renderToStaticMarkup(<TurnHold />);

  expect(native.pages).toEqual([
    { landscape: false, left: 0, right: 0 },
    { landscape: true, left: 52, right: 48 },
  ]);
});

it('holds nothing on a tablet or where the module is not linked', () => {
  native.frame = { x: 0, y: 0, width: 1280, height: 800 };
  renderToStaticMarkup(<TurnHold />);
  native.linked = false;
  native.frame = { x: 0, y: 0, width: 411, height: 914 };
  renderToStaticMarkup(<TurnHold />);

  expect(native.pages).toEqual([]);
});
