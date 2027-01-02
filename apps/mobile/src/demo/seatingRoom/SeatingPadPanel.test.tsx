// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PadPanel } from './SeatingPadPanel.tsx';

vi.mock('react-native', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    Animated: { View: Box },
    Pressable: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
  };
});
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ covered, children }: { covered: boolean; children: ReactNode }) => (
    <section data-covered={covered}>{children}</section>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({ usePullToClose: () => ({}), useRise: () => 0 }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ AtFirstLine: () => null, Words: () => null }));
vi.mock('./SeatingPadDrawing.tsx', () => ({ hidden: {} }));
vi.mock('./SeatingPadWords.tsx', () => ({ usePadGrown: () => false }));
vi.mock('./SeatingRoomParts.tsx', () => ({ INK2: '', shared: {} }));
vi.mock('./SeatingRoomSpeech.tsx', () => ({ useSpeech: () => ({}) }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each([true, false])(
  'gives up the keyboard’s focus, head and all, only under another panel: %s (sc-190522)',
  (covered) => {
    act(() =>
      root.render(
        <PadPanel
          upright={false}
          tall={0}
          head={<b>Guests</b>}
          covered={covered}
          style={null}
          onClose={() => undefined}
          testID="panel"
        >
          <i>Rows</i>
        </PadPanel>,
      ),
    );

    expect(host.querySelector(`[data-covered="${covered}"]`)?.textContent).toBe('GuestsRows');
  },
);
