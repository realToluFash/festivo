// @vitest-environment jsdom
import { type ReactNode, act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { reduce, startFlow } from './automaticFlow.ts';
import { PreviewSheet } from './AutomaticPreview.tsx';
import { type StateKey, STARTS } from './automaticStates.ts';

const { Drawn } = vi.hoisted(() => ({
  Drawn: ({ children }: { children?: ReactNode }) => children,
}));
const seen = vi.hoisted(() => ({ atEnd: false }));
vi.mock('react-native', () => ({
  Pressable: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('../../components/ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  CardHeading: () => null,
  Hairline: () => null,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
}));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ Card: Drawn, WideButton: () => null }));
vi.mock('./automaticLines.ts', () => ({
  nameOf: () => 'name',
  rulesWords: () => 'Who gets it',
  whenItGoes: () => [],
}));
vi.mock('./AutomaticParts.tsx', () => ({
  INK2: 'ink',
  Prose: Drawn,
  SmallHead: Drawn,
}));
vi.mock('./AutomaticReceived.tsx', () => ({ Received: () => null }));
vi.mock('./AutomaticSheet.tsx', () => ({
  AutomaticSheet: ({ startsAtEnd, children }: { startsAtEnd: boolean; children: ReactNode }) => {
    seen.atEnd = startsAtEnd;

    return children;
  },
}));
vi.mock('../writeToGuests/WriteSpeech.tsx', () => ({
  useSpeech: () => ({ event: { name: 'Adaeze & Tunde’s wedding' } }),
}));
vi.mock('./AutomaticSpeech.tsx', () => ({ useWords: () => ({ t: (key: string) => key }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

function Sheet({ state }: { state: StateKey }) {
  const [flow, move] = useReducer(reduce, STARTS[state](), startFlow);

  return flow.layer?.kind === 'preview' ? (
    <PreviewSheet layer={flow.layer} flow={flow} act={move} />
  ) : null;
}

const open = (state: StateKey) => act(() => root.render(<Sheet key={state} state={state} />));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('opens at its rules in the state that has them open, and is not sent to its end by a press', () => {
  open('preview-rules');
  expect(seen.atEnd).toBe(true);
  open('preview');
  expect(seen.atEnd).toBe(false);
  act(() =>
    host.querySelector<HTMLElement>('[data-testid="demo.automatic.preview.rules"]')?.click(),
  );

  expect([host.textContent, seen.atEnd]).toEqual([expect.stringContaining('Who gets it'), false]);
});
