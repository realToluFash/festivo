// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextField } from '../../components/Field.tsx';
import {
  fieldLeft,
  focusedField,
  watchFocusedFieldReshaped,
  watchFocusedFieldTyped,
} from '../../components/focusedField.ts';
import { CaretBox, wordsToCaret } from './CaretBox.tsx';
import { MessageField } from './WriteField.tsx';
import { Rows } from './useWholeRows.ts';
import type { Say } from './writeWords.ts';

const WORDS = 'You can reply from your invitation, and it takes a minute.';
const seen = vi.hoisted(() => ({
  field: null as ComponentProps<typeof TextField> | null,
  laid: new Map<string, (event: unknown) => void>(),
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: 'all of it' },
  View: ({
    ref,
    testID,
    style,
    onFocus,
    onLayout,
    children,
  }: {
    ref?: Ref<HTMLDivElement>;
    testID?: string;
    style: unknown;
    onFocus?: () => void;
    onLayout: (event: unknown) => void;
    children?: ReactNode;
  }) => {
    if (testID != null) seen.laid.set(testID, onLayout);

    return (
      <div ref={ref} data-testid={testID} data-all={style === 'all of it'} onFocus={onFocus}>
        {children}
      </div>
    );
  },
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('../../components/Field.tsx', () => ({
  TextField: (props: ComponentProps<typeof TextField>) => {
    seen.field = props;

    return <button type="button">{props.children}</button>;
  },
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  screenReaderHolds: () => Promise.resolve(false),
}));

const say = ((key: string) => (key.endsWith('greeting') ? 'Greeting' : key)) as unknown as Say;

const standing = { place: vi.fn(), forget: vi.fn(), cut: [], bring: vi.fn(), waits: () => false };

function Message({ wrong }: { wrong: boolean }) {
  const [wire, setWire] = useState(WORDS);
  const [at, setAt] = useState<number | null>(null);

  return (
    <CaretBox t={say} wire={wire} at={at} size={17} wrong={wrong}>
      <MessageField
        t={say}
        wire={wire}
        wrong={wrong}
        size={17}
        fieldRef={useRef<TextInputInstance | null>(null)}
        caretRef={useRef({ at: 0, next: null })}
        onCaret={setAt}
        onWire={setWire}
      />
    </CaretBox>
  );
}

let root: Root;
const draw = (wrong = false) =>
  act(() =>
    root.render(
      <Rows.Provider value={standing}>
        <Message wrong={wrong} />
      </Rows.Provider>,
    ),
  );
const lay = (height: number) =>
  seen.laid.get('demo.write.body.sight')?.({ nativeEvent: { layout: { y: 0, height } } });
let stops: (() => void)[] = [];
const sight = () => document.querySelector<HTMLElement>('[data-testid="demo.write.body.sight"]');
const caret = (at: number) =>
  act(() =>
    seen.field?.onSelectionChange?.({
      nativeEvent: { selection: { start: at, end: at } },
    } as never),
  );

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  draw();
  act(() => document.querySelector('button')?.focus());
});
afterEach(() => {
  act(() => root.unmount());
  fieldLeft(focusedField());
  stops.forEach((stop) => stop());
  stops = [];
  document.body.replaceChildren();
});

it('ends the words with the whole word the caret is in', () => {
  expect(wordsToCaret(WORDS, WORDS.indexOf('invitation') + 3)).toBe(
    'You can reply from your invitation,',
  );
  expect(wordsToCaret('One line\n\nand on', 9)).toBe('One line\n\u200b');
  expect(wordsToCaret(WORDS, 0)).toBe('You');
  expect(wordsToCaret(WORDS, WORDS.length)).toBeNull();
  expect(wordsToCaret(WORDS, null)).toBeNull();
});

it('keeps all of the field in sight until the caret is moved back into it', () => {
  expect(focusedField()).toBe(sight());
  expect(sight()?.dataset['all']).toBe('true');

  caret(WORDS.indexOf('from'));

  expect(focusedField()).toBe(sight());
  expect(sight()?.dataset['all']).toBe('false');
  expect(sight()?.textContent).toBe('You can reply from');
});

it('asks for the caret’s line again as it moves, and as something is typed', () => {
  const [reshaped, typed] = [vi.fn(), vi.fn()];
  stops = [watchFocusedFieldReshaped(reshaped), watchFocusedFieldTyped(typed)];

  lay(30);
  expect(reshaped).toHaveBeenCalledOnce();

  act(() => seen.field?.onChangeText?.(`${WORDS} Yes`));
  expect(typed).toHaveBeenCalledOnce();
});

it('is placed as far as the foot of a line, or of its error', () => {
  const placed = () => {
    const [at, laid] = standing.place.mock.lastCall ?? [];
    const { y, height } = laid.nativeEvent.layout;

    return at === 'message/box/caret' ? { y, high: height } : at;
  };
  lay(110);
  expect(placed()).toEqual({ y: 0, high: 106 });
  draw(true);
  lay(140);
  expect(placed()).toEqual({ y: 0, high: 140 });
  caret(3);
  lay(34);

  expect(placed()).toEqual({ y: 0, high: 30 });
});
