// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { LayerBody } from './WriteLayer.tsx';

vi.mock('react-native', () => ({
  Animated: { Value: class {}, View: () => null },
  Keyboard: { isVisible: () => false },
  Platform: { OS: 'ios' },
  ScrollView: ({ scrollEnabled }: { scrollEnabled: boolean }) => <i data-scrolls={scrollEnabled} />,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/messages/conversationScrollRules.ts', () => ({}));
vi.mock('../../components/Screen.tsx', async () => ({
  ScreenScroll: (await import('react')).createContext(null),
  useWindowOrigin: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../Behind.tsx', () => ({}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({ TURNED_MS: 0, useLayerScroll: () => ({ handlers: {} }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({}));
vi.mock('../overviewStages/overviewStagesTokens.ts', () => ({ BOARD: {} }));

it.each([
  [undefined, 'true'],
  [true, 'false'],
])('stands still under a row being dragged: %s', (still, scrolls) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <LayerBody foot={16} {...(still != null && { still })}>
        {null}
      </LayerBody>,
    ),
  );

  expect(host.querySelector('i')?.dataset.scrolls).toBe(scrolls);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
