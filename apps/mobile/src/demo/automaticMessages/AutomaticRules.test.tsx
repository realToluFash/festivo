// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DeliveryRules } from './AutomaticRules.tsx';

const LINK = { x: 700, y: 200, width: 120, height: 44 };
const shell = vi.hoisted(() => ({ layout: 'landscape' }));
const drawn = vi.hoisted(() => ({ card: {} as Record<string, unknown> }));
vi.mock('react-native', () => ({
  Animated: {
    View: ({ style, children }: { style: object[]; children: ReactNode }) => {
      drawn.card = Object.assign({}, ...style);
      return children;
    },
  },
  Pressable: () => null,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 20 }) }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => shell.layout }));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => ({ current: null }), useRise: () => 0 }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => children,
  useStacked: () => false,
}));
vi.mock('../writeToGuests/WriteFrame.tsx', () => ({ useGutter: () => 16 }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children }: { children: ReactNode }) => children,
  useSpot: () => LINK,
  useWholeWindow: () => ({ width: 1194, height: 834 }),
}));
vi.mock('./AutomaticParts.tsx', () => ({
  MoreFade: () => null,
  Prose: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./AutomaticSheet.tsx', () => ({ AutomaticSheet: () => null }));
vi.mock('./AutomaticSpeech.tsx', () => ({ useWords: () => ({ t: (key: string) => key }) }));
vi.mock('./automaticLines.ts', () => ({ nameOf: () => 'name', rulesWords: () => 'rules' }));
vi.mock('./automaticWords.ts', () => ({ story: () => 'words' }));

let root: ReturnType<typeof createRoot>;
const view = { current: null as ViewInstance | null };

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ['phone', 250],
  ['landscape', 240],
  ['portrait', 240],
])('on %s the rules card starts at %i, under the link that ends at 244', async (layout, top) => {
  shell.layout = layout;
  await act(async () => root.render(<DeliveryRules root={view} by={view} act={() => {}} />));

  expect(drawn.card).toMatchObject({ top, maxHeight: 834 - top - 20 });
});
