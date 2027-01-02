// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SETTLED_MS } from '../../kit/keyboard.ts';
import { useHiddenKeysBack } from './useHiddenKeysBack.ts';

type Heard = (event: { endCoordinates: { screenY: number; height: number } }) => void;

const phone = vi.hoisted(() => ({ os: 'ios', heard: new Map<string, unknown>() }));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.os;
    },
  },
  Dimensions: { get: () => ({ height: 1024 }) },
  Keyboard: {
    isVisible: () => false,
    metrics: () => undefined,
    addListener: (name: string, hear: unknown) => {
      phone.heard.set(name, hear);

      return { remove: () => phone.heard.delete(name) };
    },
  },
}));

let root: Root;
let did: string[];
let focused: boolean;
let focusedNow: (input: TextInputInstance | null) => () => void;
const input = {
  isFocused: () => focused,
  focus: () => did.push('focus'),
  blur: () => did.push('blur'),
  setNativeProps: (props: { showSoftInputOnFocus: boolean }) =>
    did.push(props.showSoftInputOnFocus ? 'keys on' : 'keys off'),
} as unknown as TextInputInstance;

const tell = (name: string, height: number) =>
  (phone.heard.get(name) as Heard)({ endCoordinates: { screenY: 1024 - height, height } });

function Box() {
  const back = useHiddenKeysBack();
  useEffect(() => {
    focusedNow = back;
  });

  return null;
}

const open = () => act(() => root.render(<Box />));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  phone.os = 'ios';
  did = [];
  focused = true;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  expect(phone.heard.size).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('asks for the keys afresh when the hide key shrank them and focus left them down', () => {
  open();
  tell('keyboardWillShow', 400);
  tell('keyboardWillChangeFrame', 55);
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS);
  expect(did).toEqual(['keys off', 'blur', 'focus']);

  vi.advanceTimersByTime(SETTLED_MS);
  expect(did).toEqual(['keys off', 'blur', 'focus', 'keys on']);
});

it('leaves a field alone whose keys came up with its focus, as after Return', () => {
  open();
  tell('keyboardWillShow', 400);
  tell('keyboardWillHide', 0);
  focusedNow(input);
  tell('keyboardWillShow', 400);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(did).toEqual([]);
});

it('leaves a hardware keyboard’s field alone, where only a bar has shown', () => {
  open();
  tell('keyboardWillShow', 55);
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(did).toEqual([]);
});

it('does nothing once the box has gone, or focus has moved on', () => {
  open();
  tell('keyboardWillShow', 400);
  tell('keyboardWillHide', 0);
  focusedNow(input)();
  vi.advanceTimersByTime(SETTLED_MS * 2);
  focused = false;
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(did).toEqual([]);
});

it('listens to nothing on Android, whose own focus raises the keys', () => {
  phone.os = 'android';
  open();
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(phone.heard.size).toBe(0);
  expect(did).toEqual([]);
});
