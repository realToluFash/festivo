import { readFileSync } from 'node:fs';

import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CodeError } from '../kit/accountPage.ts';

const device = vi.hoisted(() => ({ refused: [] as unknown[], checked: [] as unknown[] }));

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: 'View',
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@soirely/domain', () => ({ formatCountdown: (seconds: number) => `${seconds}` }));
vi.mock('../theme/tokens.ts', () => ({ tokens: {} }));
vi.mock('./Field.tsx', () => ({
  CodeField: 'CodeField',
  Field: 'Field',
  FieldError: 'FieldError',
  focusChecked: (field: unknown) => device.checked.push(field),
  focusRefused: (field: unknown) => device.refused.push(field),
  keysStayDown: () => undefined,
}));
vi.mock('./PasteCode.tsx', () => ({
  PasteCode: 'PasteCode',
  usePasteCode: () => ({ typed: () => undefined, nothing: false, onText: () => undefined }),
}));
vi.mock('./Screen.tsx', () => ({ AnswerInView: 'AnswerInView' }));
vi.mock('./Summary.tsx', () => ({
  FocusedScreen: 'FocusedScreen',
  Line: 'Line',
  TextAction: 'TextAction',
}));
vi.mock('./Text.tsx', () => ({ Text: 'Text' }));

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

const { VerifyScreen } = await import('./AccountVerify.tsx');

// Slots in order: sent, error, refusal, verifying, the code, the field, pasted.
const error = () => hook.slots[1] as { value: unknown };
const codeField = () => hook.slots[5];

function verifyButton(
  code: string,
  onVerify: (code: string) => Promise<null>,
  refusesFirst?: (code: string) => CodeError | null,
): { onPress: () => void } {
  hook.at = 0;
  const screen = VerifyScreen({
    open: true,
    title: 'Check your email',
    lead: '',
    codeLabel: 'Code',
    errors: {} as Record<CodeError, string>,
    spent: null,
    wait: 0,
    prefill: code,
    opener: { current: null },
    onClose: () => undefined,
    refusesFirst,
    onVerify,
    onResend: () => Promise.resolve(true),
    onTextInstead: null,
  }) as ReactElement<{ verb: { onPress: () => void } }>;

  return screen.props.verb;
}

describe('Verify, turning only for what it sends (sc-170868)', () => {
  beforeEach(() => {
    hook.slots = [];
    Object.assign(device, { refused: [], checked: [] });
  });

  it('refuses a code refusesFirst finds without turning or sending, so One moment… is not said', async () => {
    const onVerify = vi.fn(() => Promise.resolve(null));
    const verb = verifyButton('', onVerify, (code) => (code === '' ? 'blank' : null));
    const turned: unknown[] = [];
    Object.defineProperty(hook.slots[3], 'value', {
      get: () => turned.at(-1) ?? false,
      set: (value: unknown) => turned.push(value),
    });
    verb.onPress();
    await vi.waitFor(() => expect(error().value).toBe('blank'));

    expect(onVerify).not.toHaveBeenCalled();
    expect(turned).toEqual([]);
    expect(device.checked).toEqual([codeField()]);
  });

  it('sends a code refusesFirst lets through', async () => {
    const onVerify = vi.fn(() => Promise.resolve(null));
    verifyButton('123456', onVerify, () => null).onPress();
    await vi.waitFor(() => expect(onVerify).toHaveBeenCalledWith('123456'));
  });

  it('is told by Account what a code needs before it goes out', () => {
    const account = readFileSync(new URL('./AccountPage.tsx', import.meta.url), 'utf8');

    expect(account).toMatch(/<VerifyScreen[^>]*?\srefusesFirst=\{codeProblem\}/u);
  });
});
