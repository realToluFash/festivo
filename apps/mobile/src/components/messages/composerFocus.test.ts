// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BLANK, confirmCheckedFollowUp, takesPress } from '../../kit/guestMessages.ts';
import type { TextFieldProps } from '../Field.tsx';

const fields = new Map<string, TextFieldProps>();
const raiseKeysOn = vi.fn();

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  StyleSheet: { create: <T>(styles: T) => styles, hairlineWidth: 1 },
  View: ({ style, children }: { style?: { borderWidth?: number }[]; children?: ReactNode }) =>
    createElement(
      'div',
      { 'data-border': Array.isArray(style) ? style.filter(Boolean).at(-1)?.borderWidth : null },
      children,
    ),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../layout/useLayout.ts', () => ({}));
vi.mock('../AlertLine.tsx', () => ({}));
vi.mock('../Field.tsx', () => ({
  TextField: (props: TextFieldProps) => {
    if (props.testID != null) fields.set(props.testID, props);
    return null;
  },
}));
vi.mock('../keyboardWatch.ts', () => ({ raiseKeysOn }));
vi.mock('../Glyph.tsx', () => ({}));
vi.mock('../MessageMarks.tsx', () => ({}));
vi.mock('../screenReaderFocus.ts', () => ({}));
vi.mock('../SettingsParts.tsx', () => ({}));
vi.mock('../Summary.tsx', () => ({}));
vi.mock('../Text.tsx', () => ({}));
vi.mock('../Title.tsx', () => ({}));
vi.mock('./LetThemKnowBy.tsx', () => ({}));

const { NewComposer } = await import('./Composer.tsx');

function composer() {
  const container = document.createElement('div');
  const root = createRoot(container);
  let bodyOwnsKeyboard = false;
  const body: Pick<TextInputInstance, 'focus' | 'isFocused'> = {
    focus: vi.fn(() => {
      bodyOwnsKeyboard = true;
    }),
    isFocused: () => bodyOwnsKeyboard,
  };
  const bodyRef = { current: body as TextInputInstance };
  const focusMessageRef: { current: (() => void) | null } = { current: null };
  const onWrite = vi.fn();
  const noop = () => {};
  const draw = (messageKeysUp: boolean, onConfirm?: () => void) =>
    act(() =>
      root.render(
        createElement(NewComposer, {
          written: BLANK,
          refused: {},
          tight: false,
          busy: false,
          tools: false,
          autoFocus: false,
          messageKeysUp,
          bodyRef,
          focusMessageRef,
          subjectRef: { current: null },
          sendRef: { current: null },
          insertRef: { current: null },
          previewOff: null,
          onWrite,
          onCaret: noop,
          onInsert: noop,
          onPreview: noop,
          onSend: noop,
          onConfirm,
        }),
      ),
    );

  return {
    body,
    keyboardOnMessage: (ownsKeyboard: boolean) => {
      bodyOwnsKeyboard = ownsKeyboard;
    },
    focusMessage: () => act(() => focusMessageRef.current?.()),
    border: () => container.firstElementChild?.getAttribute('data-border'),
    draw,
    onWrite,
    type: (text: string) => act(() => fields.get('messages.body')?.onChangeText?.(text)),
    stop: () => act(() => root.unmount()),
  };
}

describe('Android New message composer focus', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    raiseKeysOn.mockClear();
    fields.clear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('requests native focus when Gboard opens on Message without a focus event', () => {
    const one = composer();
    one.draw(false);
    expect(one.border()).toBe('1.5');

    one.keyboardOnMessage(true);
    one.draw(true);

    expect(raiseKeysOn).toHaveBeenCalledExactlyOnceWith(one.body);
    expect(one.border()).toBe('2');
    one.type('X');
    expect(raiseKeysOn).toHaveBeenCalledTimes(1);
    act(() => fields.get('messages.body')?.onFocus?.({} as never));
    expect(one.border()).toBe('2');
    one.type('XY');
    expect(raiseKeysOn).toHaveBeenCalledTimes(1);
    expect(one.onWrite).toHaveBeenLastCalledWith({ message: 'XY' });
    one.keyboardOnMessage(false);
    act(() => fields.get('messages.body')?.onBlur?.({} as never));
    expect(one.border()).toBe('1.5');
    one.stop();
  });

  it('requests focus once per keyboard opening when Gboard types without a focus event', () => {
    const one = composer();
    one.draw(true);
    expect(raiseKeysOn).not.toHaveBeenCalled();

    one.type('X');
    one.type('XY');
    expect(raiseKeysOn).toHaveBeenCalledExactlyOnceWith(one.body);
    expect(one.onWrite).toHaveBeenLastCalledWith({ message: 'XY' });
    expect(one.border()).toBe('2');

    one.draw(false);
    expect(one.border()).toBe('1.5');
    one.draw(true);
    one.type('XYZ');
    expect(raiseKeysOn).toHaveBeenCalledTimes(2);
    one.stop();
  });

  it('recovers Message focus before typing when Insert returns to a focused input with Gboard up', () => {
    const one = composer();
    one.draw(true);
    expect(one.border()).toBe('1.5');

    one.keyboardOnMessage(true);
    one.focusMessage();

    expect(one.border()).toBe('2');
    expect(raiseKeysOn).toHaveBeenCalledExactlyOnceWith(one.body);
    one.type('XY');
    expect(raiseKeysOn).toHaveBeenCalledTimes(1);
    one.stop();
  });

  it('moves focus from Subject without sending a second native focus request', () => {
    const one = composer();
    one.draw(true);
    act(() => fields.get('messages.subject')?.onFocus?.({} as never));
    act(() => fields.get('messages.subject')?.onSubmitEditing?.({} as never));
    act(() => fields.get('messages.subject')?.onBlur?.({} as never));

    expect(one.border()).toBe('2');
    expect(one.body.focus).toHaveBeenCalledTimes(1);
    one.type('XY');
    expect(raiseKeysOn).not.toHaveBeenCalled();
    one.stop();
  });

  it('submits the focused field with Go only when given a confirmation action', () => {
    const one = composer();
    const onConfirm = vi.fn();
    one.draw(true);

    expect(fields.get('messages.body')?.onSubmitEditing).toBeUndefined();
    expect(fields.get('messages.subject')?.returnKeyType).toBe('next');
    one.draw(true, onConfirm);

    for (const id of ['messages.body', 'messages.subject']) {
      const field = fields.get(id);
      expect(field?.returnKeyType).toBe('go');
      expect(field?.submitBehavior).toBe('submit');
      act(() => field?.onSubmitEditing?.({} as never));
    }
    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(one.onWrite).not.toHaveBeenCalled();

    one.draw(false);
    expect(fields.get('messages.body')?.onSubmitEditing).toBeUndefined();
    one.stop();
  });

  it('sends a checked follow-up once when Go is pressed twice and Send is tapped', () => {
    const one = composer();
    const send = vi.fn();
    const draft = {
      written: { ...BLANK, message: 'The doors open at six.' },
      step: { kind: 'check' as const, channels: BLANK.channels },
    };
    const taken: { current: typeof draft | null } = { current: null };
    const press = (written: typeof draft.written) => {
      if (takesPress(taken, draft)) send(written);
    };
    one.draw(true, () => confirmCheckedFollowUp(draft, press));

    const submit = fields.get('messages.body')?.onSubmitEditing;
    expect(submit).toBeTypeOf('function');
    act(() => {
      submit?.({} as never);
      submit?.({} as never);
    });

    const onGo = () => confirmCheckedFollowUp(draft, press);
    act(() => onGo());

    expect(send).toHaveBeenCalledExactlyOnceWith(draft.written);
    one.stop();
  });

  it('does not raise the keyboard for a text change while the keys are down', () => {
    const one = composer();
    one.draw(false);
    one.type('XY');

    expect(raiseKeysOn).not.toHaveBeenCalled();
    expect(one.onWrite).toHaveBeenLastCalledWith({ message: 'XY' });
    one.stop();
  });
});
