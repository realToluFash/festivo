// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { WideButton } from './WriteParts.tsx';

interface PressProps {
  disabled?: boolean;
  accessibilityState?: { disabled?: boolean; busy?: boolean };
}
const seen = vi.hoisted(() => ({ button: {} as PressProps }));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: (props: PressProps) => {
    seen.button = props;

    return null;
  },
}));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Measured.tsx', () => ({ Measured: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: () => null,
  Hairline: () => null,
  Mark: () => null,
  PillWords: () => null,
  Words: () => null,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
  useTextScale: () => 1,
}));
vi.mock('../SteadyWords.tsx', () => ({ SteadyWords: () => null }));
vi.mock('../WholeLine.tsx', () => ({ WholeLine: () => null }));

it.each([false, true])('is unavailable as well as busy while it is busy: %s', (busy) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <WideButton label="Check status" kind="main" busy={busy} onPress={() => {}} testID="b" />,
    ),
  );
  const { disabled, accessibilityState } = seen.button;
  act(() => root.unmount());
  vi.unstubAllGlobals();

  // React Native lets `disabled` replace the state's own, so both have to say it.
  expect([disabled, accessibilityState]).toEqual([busy, { disabled: busy, busy }]);
});
