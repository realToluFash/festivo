import { readFileSync } from 'node:fs';

import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConfirmSays, ProofAsks } from './AccountConfirm.tsx';

const device = vi.hoisted(() => ({
  focused: null as object | null,
  refused: [] as unknown[],
  checked: [] as unknown[],
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  TextInput: { State: { currentlyFocusedInput: () => device.focused } },
  View: 'View',
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./Field.tsx', () => ({
  CodeField: 'CodeField',
  Field: 'Field',
  FieldError: 'FieldError',
  focusChecked: (field: unknown) => device.checked.push(field),
  focusRefused: (field: unknown) => device.refused.push(field),
  keysStayDown: () => undefined,
}));
vi.mock('../providerSignIn.ts', () => ({ PROVIDER_NAMES: {} }));
vi.mock('./Screen.tsx', () => ({ AnswerInView: 'AnswerInView' }));
vi.mock('./Notice.tsx', () => ({ Notice: 'Notice' }));
vi.mock('./PasswordField.tsx', () => ({ PasswordField: 'PasswordField' }));
vi.mock('./ProviderSignIn.tsx', () => ({ ProviderButton: 'ProviderButton' }));
vi.mock('./Summary.tsx', () => ({ FocusedScreen: 'FocusedScreen', Line: 'Line' }));

// Just enough of React for one render: state and refs keep their slot from render to render.
const hook = vi.hoisted(() => ({ slots: [] as unknown[], at: 0 }));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useState: (first: unknown) => {
      const state = slot(() => ({ value: first }));
      return [state.value, (next: unknown) => (state.value = next)];
    },
  };
});

const { ConfirmScreen } = await import('./AccountConfirm.tsx');

const asks: ProofAsks = {
  lead: 'Confirm it’s you',
  password: true,
  code: true,
  codeHelp: '',
  instead: null,
};

// Refs are the first slots: password, code, then the two fields.
const passwordField = () => hook.slots[2] as { current: unknown };
const codeField = () => hook.slots[3] as { current: unknown };

type Verb = { onPress: () => void; busyHeard?: string };

function confirm(
  onContinue: () => Promise<ConfirmSays | null>,
  verb?: string,
  blankFirst?: () => boolean,
): Verb {
  hook.at = 0;
  const screen = ConfirmScreen({
    open: true,
    asks,
    verb,
    ...(blankFirst && { blankFirst }),
    opener: { current: null },
    onClose: () => undefined,
    onContinue,
  }) as ReactElement<{ verb: Verb }>;
  passwordField().current = { name: 'Your password' };
  codeField().current = { name: 'Code' };

  return screen.props.verb;
}

// The password and the code are the first two refs.
function typed(password: string, code: string): void {
  (hook.slots[0] as { current: string }).current = password;
  (hook.slots[1] as { current: string }).current = code;
}

async function refuse(says: ConfirmSays): Promise<void> {
  const verb = confirm(() => Promise.resolve(says));
  typed('secret', '123456');
  verb.onPress();
  await vi.waitFor(() => expect(hook.slots[4]).toMatchObject({ value: says }));
}

describe('Confirm it’s you, refused by the server (sc-20208)', () => {
  beforeEach(() => {
    hook.slots = [];
    Object.assign(device, { focused: null, refused: [], checked: [] });
  });

  it('leaves the keys in Code when the server refuses the password, as Android reads them over the Modal (qa3 #111406)', async () => {
    device.focused = { name: 'Code' };
    await refuse({ password: 'Wrong password', code: null, checked: false });

    expect(device.refused).toEqual([]);
  });

  it('takes focus to the field the refusal names when no field holds it', async () => {
    await refuse({ password: 'Wrong password', code: null, checked: false });

    expect(device.refused).toEqual([passwordField()]);
  });

  it('hands a client check to the field it found, whatever holds focus', async () => {
    device.focused = { name: 'Your password' };
    await refuse({ password: null, code: 'Enter the code', checked: true });

    expect(device.checked).toEqual([codeField()]);
    expect(device.refused).toEqual([]);
  });
});

describe('Confirm it’s you, turning only for what it sends (sc-170868)', () => {
  beforeEach(() => {
    hook.slots = [];
    Object.assign(device, { focused: null, refused: [], checked: [] });
  });

  it('refuses a blank password without turning or sending, so Checking… is not said', async () => {
    const onContinue = vi.fn(() => Promise.resolve(null));
    const verb = confirm(onContinue);
    typed('', '123456');
    const turned: unknown[] = [];
    const checking = hook.slots[5] as { value: unknown };
    Object.defineProperty(checking, 'value', {
      get: () => turned.at(-1) ?? false,
      set: (value: unknown) => turned.push(value),
    });
    verb.onPress();
    await vi.waitFor(() =>
      expect(hook.slots[4]).toMatchObject({
        value: { password: 'waysCard.passwordBlank', code: null, checked: true },
      }),
    );

    expect(onContinue).not.toHaveBeenCalled();
    expect(turned).toEqual([]);
    expect(device.checked).toEqual([passwordField()]);
  });

  it('refuses a blank code the same way', async () => {
    const onContinue = vi.fn(() => Promise.resolve(null));
    const verb = confirm(onContinue);
    typed('secret', '  ');
    verb.onPress();
    await vi.waitFor(() =>
      expect(hook.slots[4]).toMatchObject({ value: { code: 'waysCard.codeBlank', checked: true } }),
    );

    expect(onContinue).not.toHaveBeenCalled();
  });

  it('sends a blank code when the caller says the press goes out whatever is typed', async () => {
    const onContinue = vi.fn(() => Promise.resolve(null));
    const verb = confirm(onContinue, undefined, () => false);
    typed('secret', '');
    verb.onPress();
    await vi.waitFor(() => expect(onContinue).toHaveBeenCalledWith('secret', ''));

    expect(hook.slots[4]).toMatchObject({ value: { password: null, code: null } });
  });

  it('is told by Security that a press after the limit sends the held proof, blank or not', () => {
    const security = readFileSync(new URL('./SecurityPage.tsx', import.meta.url), 'utf8');

    expect(security).toMatch(/<ConfirmScreen[^>]*?\sblankFirst=\{\(\) => !spent\.current\}/u);
  });

  it('says Checking… for Continue, and leaves a caller’s own verb to One moment…', () => {
    expect(confirm(() => Promise.resolve(null)).busyHeard).toBe('waysCard.checking');
    expect(confirm(() => Promise.resolve(null), 'Make an owner').busyHeard).toBeUndefined();
  });
});
