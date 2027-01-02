// @vitest-environment jsdom
import { type ReactNode, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';

import { GrowingFieldScreen } from './GrowingFieldScreen.tsx';
import { SAMPLE } from './growingFieldRules.ts';

interface Props {
  children?: ReactNode;
  testID?: string;
  value?: string;
  autoFocus?: boolean;
  onPress?: () => void;
  onContentSizeChange?: () => void;
}

const seen = vi.hoisted(() => ({
  mounts: 0,
  reshaped: vi.fn(),
  inSight: vi.fn(() => ({ resized: () => undefined })),
  content: undefined as (() => void) | undefined,
}));

vi.mock('react-native', () => {
  const View = ({ children }: Props) => <div>{children}</div>;
  return {
    KeyboardAvoidingView: View,
    View,
    ScrollView: ({ children, onContentSizeChange }: Props) => {
      seen.content = onContentSizeChange;
      return <div>{children}</div>;
    },
    Pressable: ({ children, onPress, testID }: Props) => (
      <button type="button" data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    StyleSheet: { create: (styles: unknown) => styles },
    useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const { Box } = vi.hoisted(() => ({
  Box: ({ testID, value, autoFocus }: Props) => {
    const [mount] = useState(() => (seen.mounts += 1));
    return (
      <i data-testid={testID} data-mount={mount} data-keys={autoFocus === true}>
        {value}
      </i>
    );
  },
}));
const { Plain } = vi.hoisted(() => ({
  Plain: ({ children }: Props) => <div>{children}</div>,
}));
vi.mock('./GrowingBox.tsx', () => ({ GrowingBox: Box, BoxInSight: Plain }));
vi.mock('../../components/EventEdits.tsx', () => ({ EventField: Plain, NoteBox: Box }));
vi.mock('../../components/MomentPick.tsx', () => ({ BoxField: Box }));
vi.mock('../../components/Text.tsx', () => ({ Text: Plain }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  LIFT: { avoid: null, adjustScrollInsets: true },
}));
vi.mock('../../components/focusedField.ts', () => ({
  focusedField: () => 'the field typed in',
  fieldReshaped: seen.reshaped,
}));
vi.mock('../../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: seen.inSight,
}));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: Plain }));
vi.mock('../DemoScreen.tsx', () => ({ NavBar: () => null }));

let host: HTMLElement;
const at = (id: string) => {
  const found = host.querySelector<HTMLElement>(`[data-testid="demo.growingField.${id}"]`);
  if (found == null) throw new Error(`no ${id}`);
  return found;
};
const press = (id: string) => act(() => at(id).click());
const open = (state: 'empty' | 'focused' | 'tall') =>
  act(() => createRoot(host).render(<GrowingFieldScreen state={state} />));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  vi.clearAllMocks();
});

it('draws the growing fields afresh at each sample, so each box is measured for its new words', () => {
  open('empty');
  for (const [step, words] of [
    ['fill.one', SAMPLE.host],
    ['fill.two', SAMPLE.hostLong],
    ['clear', ''],
  ] as const) {
    const was = ['host', 'describe', 'note'].map((id) => at(id).dataset['mount']);
    press(step);
    expect(at('host').textContent).toBe(words);
    ['host', 'describe', 'note'].forEach((id, index) =>
      expect(at(id).dataset['mount'], `${id} after ${step}`).not.toBe(was[index]),
    );
  }
});

it.each([
  ['focused', 'host'],
  ['tall', 'note'],
] as const)('opens %s with the keys on %s, and no sample raises them again', (state, field) => {
  open(state);
  expect(at(field).dataset['keys']).toBe('true');
  press('fill.two');
  expect(at(field).dataset['keys']).toBe('false');
});

it('keeps the field typed in above the keys, again each time the form changes height', () => {
  open('tall');
  expect(seen.inSight).toHaveBeenCalled();
  seen.content?.();
  expect(seen.reshaped).toHaveBeenCalledWith('the field typed in');
});
