// @vitest-environment jsdom
import { type ComponentProps, act, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type Root, createRoot } from 'react-dom/client';
import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextField } from '../../components/Field.tsx';
import { MessageField } from './WriteField.tsx';
import type { Say } from './writeWords.ts';

const LINE = 10;
const linesOf = (words: string) => Math.ceil(words.length / LINE);
const field = vi.hoisted(() => ({
  holds: '',
  lines: 0,
  onChangeText: undefined as ((words: string) => void) | undefined,
}));

vi.mock('react-native', () => ({ StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock('../../components/Text.tsx', () => ({ Text: () => null }));
vi.mock('../../components/Field.tsx', () => ({
  /** As React Native lays one out on iOS: by the words it holds, and only then does it hold those it is given. */
  TextField: ({ children, style, onChangeText }: ComponentProps<typeof TextField>) => {
    const words = String(children);
    const look = JSON.stringify(style);
    useLayoutEffect(() => {
      field.onChangeText = onChangeText;
    });
    useLayoutEffect(() => {
      field.lines = linesOf(field.holds);
      field.holds = words;
    }, [words, look]);

    return null;
  },
}));

const say = ((key: string) => key) as unknown as Say;

function Message() {
  const [wire, setWire] = useState('Nine left');

  return (
    <MessageField
      t={say}
      wire={wire}
      wrong={false}
      size={17}
      fieldRef={useRef<TextInputInstance | null>(null)}
      caretRef={useRef({ at: 0, next: null })}
      onCaret={() => undefined}
      onWire={setWire}
    />
  );
}

let root: Root;
/** Each is in the field before the app hears of the first. */
const atOnce = (...typed: readonly string[]) => {
  field.holds = typed.at(-1) ?? '';
  for (const words of typed) act(() => field.onChangeText?.(words));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Message />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('has room for a line that the second of two letters starts, and gives it back', () => {
  atOnce('Nine left.', 'Nine left. ');
  expect(field.lines).toBe(2);
  atOnce('Nine left.', 'Nine left');

  expect(field.lines).toBe(1);
});

it('has room for the line again when its first letter goes and comes back at once', () => {
  atOnce('Nine left. ');
  expect(field.lines).toBe(2);

  field.holds = 'Nine left. ';
  act(() => {
    for (const words of ['Nine left.', 'Nine left. ']) {
      flushSync(() => field.onChangeText?.(words));
    }
  });
  expect(field.lines).toBe(2);
});
