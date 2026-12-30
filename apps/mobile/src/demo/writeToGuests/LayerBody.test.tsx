// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { LayerBody } from './WriteLayer.tsx';

const shell = vi.hoisted(() => ({ layout: 'phone' }));

vi.mock('react-native', () => ({
  Animated: { Value: class {}, View: () => null },
  Keyboard: { isVisible: () => false },
  Platform: { OS: 'ios' },
  ScrollView: ({ scrollsToTop }: { scrollsToTop: boolean }) => <i data-to-top={scrollsToTop} />,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/messages/conversationScrollRules.ts', () => ({}));
vi.mock('../../components/Screen.tsx', async () => ({
  ScreenScroll: (await import('react')).createContext(null),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => shell.layout }));
vi.mock('../Behind.tsx', () => ({}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({ TURNED_MS: 0, useLayerScroll: () => ({ handlers: {} }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({}));

it.each([
  ['phone', 'true'],
  ['landscape', 'false'],
  ['portrait', 'false'],
])('goes to its top at a press by the clock on a phone alone: %s', (layout, goes) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  shell.layout = layout;
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<LayerBody foot={16}>{null}</LayerBody>));

  expect(host.querySelector('i')?.dataset.toTop).toBe(goes);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
