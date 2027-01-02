// @vitest-environment jsdom
import {
  type ComponentProps,
  type FocusEventHandler,
  type ReactNode,
  type Ref,
  act,
  useRef,
} from 'react';
import { StyleSheet, type ViewInstance } from 'react-native';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextField } from '../../components/Field.tsx';
import { fieldLeft, focusedField, useFocusedFieldWatch } from '../../components/focusedField.ts';
import { BoxInSight, GrowingBox } from './GrowingBox.tsx';

const device = vi.hoisted(() => ({ os: 'ios', pixels: 2, scale: 1 }));
const seen = vi.hoisted(() => ({ field: null as ComponentProps<typeof TextField> | null }));

vi.mock('react-native', () => ({
  PixelRatio: { get: () => device.pixels },
  Platform: {
    get OS() {
      return device.os;
    },
  },
  StyleSheet: {
    create: (styles: unknown) => styles,
    flatten: (style: unknown) =>
      Object.assign({}, ...[style].flat(Infinity).filter((part) => part !== false)),
  },
  View: ({
    ref,
    onFocus,
    onBlur,
    children,
  }: {
    ref?: Ref<HTMLDivElement>;
    onFocus?: FocusEventHandler;
    onBlur?: FocusEventHandler;
    children?: ReactNode;
  }) => (
    <div ref={ref} onFocus={onFocus} onBlur={onBlur}>
      {children}
    </div>
  ),
}));
vi.mock('../../components/Field.tsx', () => ({
  useDrawnSize: () => ({ most: undefined, scale: device.scale }),
  TextField: (props: ComponentProps<typeof TextField>) => {
    seen.field = props;

    return <button type="button" onFocus={props.onFocus as never} onBlur={props.onBlur as never} />;
  },
}));

function LabelBoxAndHelp() {
  const whole = useRef<ViewInstance>(null);

  return (
    <div ref={whole as never} id="whole" {...(useFocusedFieldWatch(whole) as object)}>
      Label
      <BoxInSight>
        <GrowingBox accessibilityLabel="Arrival note" />
      </BoxInSight>
      Help
    </div>
  );
}

let root: Root;
const draw = (on: Partial<typeof device> = {}) => {
  Object.assign(device, on);
  act(() => root.render(<LabelBoxAndHelp />));
};
const control = () => {
  const found = document.querySelector('button');
  if (found == null) throw new Error('no control');
  return found;
};
const padding = () => {
  const { paddingTop, paddingBottom } = StyleSheet.flatten(seen.field?.style) ?? {};
  return [paddingTop, paddingBottom];
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(device, { os: 'ios', pixels: 2, scale: 1 });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  fieldLeft(focusedField());
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it.each([
  ['an iPad', 2, 14.5, 14],
  ['an iPhone', 3, 44 / 3, 14],
])('pads one line to the whole pixel on %s, at rest and focused', (_, pixels, rest, lit) => {
  draw({ pixels });
  expect(padding()).toEqual([rest, rest]);

  act(() => control().focus());
  expect(padding()).toEqual([lit, lit]);

  act(() => control().blur());
  expect(padding()).toEqual([rest, rest]);
});

it('leaves the padding to the field on Android', () => {
  draw({ os: 'android' });
  expect(padding()).toEqual([undefined, undefined]);
});

it('keeps the box alone in sight, not the label and help watched around it', () => {
  draw();
  act(() => control().focus());

  const box = control().parentElement;
  expect(box?.id).not.toBe('whole');
  expect(focusedField()).toBe(box);

  act(() => control().blur());
  expect(focusedField()).toBeNull();
});
