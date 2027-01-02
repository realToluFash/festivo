// @vitest-environment jsdom
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fieldFocused, watchFocusedFieldReshaped } from '../../components/focusedField.ts';
import { NO_NEEDS } from './GuestNeeds.ts';
import { NeedsSection } from './GuestNeedsParts.tsx';
import { otherBoxPadding } from './otherBox.ts';

interface DrawnProps {
  children?: ReactNode;
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { y: number } } }) => void;
  testID?: string;
}

interface FieldProps {
  testID: string;
  style?: unknown;
  onChangeText: (typed: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

const drawn = vi.hoisted(() => ({
  layOut: (_y: number) => {},
  fields: {} as Record<string, FieldProps>,
  fontScale: 1,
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
  useWindowDimensions: () => ({ fontScale: drawn.fontScale }),
}));
vi.mock('../../components/Field.tsx', () => ({
  Field: Drawn,
  FieldError: () => null,
  TextField: (props: FieldProps) => {
    drawn.fields[props.testID] = props;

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

const type = (field: string, typed: string) =>
  act(async () => drawn.fields[field]?.onChangeText(typed));
const tap = (option: string) =>
  act(async () => host.querySelector<HTMLElement>(`[data-testid="${option}"]`)?.click());

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  followed.mockClear();
  drawn.fontScale = 1;
  drawn.fields = {};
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

it('draws the Access box at the padding that keeps its label whole at the largest text size', async () => {
  drawn.fontScale = 3.57;
  await tap('needs.access.other');
  const box = () => drawn.fields['needs.access.other'];

  expect(box()?.style).toEqual(otherBoxPadding(3.57, false));
  await act(async () => box()?.onFocus?.());
  expect(box()?.style).toEqual(otherBoxPadding(3.57, true));
  await act(async () => box()?.onBlur?.());
  expect(box()?.style).toEqual(otherBoxPadding(3.57, false));
});
