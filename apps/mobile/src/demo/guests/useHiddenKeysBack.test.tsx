// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SETTLED_MS } from '../../kit/keyboard.ts';

type Heard = (event: { endCoordinates: { screenY: number; height: number } }) => void;

const phone = vi.hoisted(() => ({
  os: 'ios',
  heard: new Map<string, Set<unknown>>(),
  frame: undefined as { screenY: number; height: number } | undefined,
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.os;
    },
  },
  Dimensions: { get: () => ({ height: 1024 }) },
  Keyboard: {
    isVisible: () => phone.frame != null,
    metrics: () => phone.frame,
    addListener: (name: string, hear: unknown) => {
      const named = phone.heard.get(name) ?? new Set();
      phone.heard.set(name, named.add(hear));

      return { remove: () => named.delete(hear) };
    },
  },
  LayoutAnimation: {},
  TextInput: { State: { currentlyFocusedInput: () => null } },
  codegenNativeCommands: () => ({}),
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

const tell = (name: string, height: number) => {
  const endCoordinates = { screenY: 1024 - height, height };
  phone.frame = name === 'keyboardWillHide' ? undefined : endCoordinates;
  act(() => phone.heard.get(name)?.forEach((hear) => (hear as Heard)({ endCoordinates })));
};
const listening = () => [...phone.heard.values()].reduce((sum, named) => sum + named.size, 0);

let useHiddenKeysBack: typeof import('./useHiddenKeysBack.ts').useHiddenKeysBack;
let heardFromImport: number;
const load = async (os: string) => {
  phone.os = os;
  phone.heard.clear();
  phone.frame = undefined;
  vi.resetModules();
  ({ useHiddenKeysBack } = await import('./useHiddenKeysBack.ts'));
  heardFromImport = listening();
};

function Box() {
  const back = useHiddenKeysBack();
  useEffect(() => {
    focusedNow = back;
  });

  return null;
}

const open = () => act(() => root.render(<Box />));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  await load('ios');
  did = [];
  focused = true;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  expect(listening()).toBe(heardFromImport);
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

it('asks for them too when the hide key was pressed before the box’s group was there', () => {
  tell('keyboardWillShow', 400);
  tell('keyboardWillChangeFrame', 55);
  open();
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(did).toEqual(['keys off', 'blur', 'focus', 'keys on']);
});

it('leaves a hardware keyboard’s field alone when its bar was up before the group was there', () => {
  tell('keyboardWillShow', 55);
  open();
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(did).toEqual([]);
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

it('does nothing on Android, whose own focus raises the keys', async () => {
  await load('android');
  open();
  tell('keyboardDidShow', 400);
  tell('keyboardDidHide', 0);
  focusedNow(input);
  vi.advanceTimersByTime(SETTLED_MS * 2);

  expect(heardFromImport).toBe(0);
  expect(did).toEqual([]);
});
