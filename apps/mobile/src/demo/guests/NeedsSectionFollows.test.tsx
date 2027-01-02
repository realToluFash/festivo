// @vitest-environment jsdom
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fieldFocused, watchFocusedFieldReshaped } from '../../components/focusedField.ts';
import { NO_NEEDS } from './GuestNeeds.ts';
import { NeedsSection } from './GuestNeedsParts.tsx';

interface DrawnProps {
  children?: ReactNode;
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { y: number } } }) => void;
  testID?: string;
}

const drawn = vi.hoisted(() => ({
  layOut: (_y: number) => {},
  type: {} as Record<string, (typed: string) => void>,
}));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({ children, onPress, onLayout, testID }: DrawnProps) => {
    if (onLayout != null) drawn.layOut = (y) => onLayout({ nativeEvent: { layout: { y } } });

    return (
      <div data-testid={testID} onClick={onPress}>
        {children}
      </div>
    );
  },
}));

vi.mock('react-native', () => ({
  Pressable: Drawn,
  ScrollView: Drawn,
  View: Drawn,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('../../components/Field.tsx', () => ({
  Field: Drawn,
  FieldError: () => null,
  TextField: (props: { testID: string; onChangeText: (typed: string) => void }) => {
    drawn.type[props.testID] = props.onChangeText;

    return null;
  },
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', () => ({ Text: Drawn }));
vi.mock('../../components/Summary.tsx', () => ({ Row: () => null }));
vi.mock('../../components/AccountCard.tsx', () => ({ LineIcon: () => null }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => {} }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../requiredFields/RequiredParts.tsx', () => ({
  Shown: ({ children }: { children?: ReactNode }) => children,
  TypedBox: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('./useOtherCursor.ts', () => ({
  useOtherCursor: (_on: boolean, _field: unknown, onTick: unknown) => onTick,
}));

const followed = vi.fn();
let root: Root;
let host: HTMLElement;
let unwatch: () => void;

function Form() {
  const [needs, setNeeds] = useState(NO_NEEDS);

  return (
    <NeedsSection
      title="Needs"
      needs={needs}
      onChange={setNeeds}
      open
      onToggle={() => {}}
      lines={{}}
      testID="needs"
    />
  );
}

const type = (field: string, typed: string) => act(async () => drawn.type[field]?.(typed));
const tap = (option: string) =>
  act(async () => host.querySelector<HTMLElement>(`[data-testid="${option}"]`)?.click());

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  followed.mockClear();
  unwatch = watchFocusedFieldReshaped(followed);
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root.render(<Form />));
  drawn.layOut(80);
  fieldFocused({ name: 'Private note' } as unknown as ViewInstance);
});

afterEach(async () => {
  await act(async () => root.unmount());
  fieldFocused(null);
  unwatch();
  vi.unstubAllGlobals();
});

it('follows the field typed in as the count above it rewraps', async () => {
  await type('needs.note', 'N');
  drawn.layOut(60);

  expect(followed).toHaveBeenCalledTimes(1);
});

it('stays with an ordinary option ticked or unticked as the count rewraps, even after typing', async () => {
  await type('needs.note', 'N');
  await tap('needs.allergies.peanuts');
  drawn.layOut(60);
  await tap('needs.allergies.peanuts');
  drawn.layOut(80);

  expect(followed).not.toHaveBeenCalled();
});
