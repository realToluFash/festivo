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
    onResend: () => Promise.resolve('sent'),
    onTextInstead: null,
  }) as ReactElement<{ verb: { onPress: () => void } }>;

  return screen.props.verb;
}

/** Each thing drawn under the screen whose props have this testID or type. */
function drawn(node: unknown, wanted: (one: ReactElement<Record<string, unknown>>) => boolean) {
  const found: ReactElement<Record<string, unknown>>[] = [];
  const visit = (each: unknown): void => {
    if (Array.isArray(each)) return each.forEach(visit);
    if (each == null || typeof each !== 'object' || !('props' in each)) return;
    const one = each as ReactElement<Record<string, unknown>>;
    if (wanted(one)) found.push(one);
    visit(one.props.children);
  };
  visit(node);

  return found;
}

function draw(more: Partial<Parameters<typeof VerifyScreen>[0]> = {}) {
  hook.at = 0;

  return VerifyScreen({
    open: true,
    title: 'Check your messages',
    lead: 'We sent a code',
    codeLabel: 'Code',
    errors: {} as Record<CodeError, string>,
    spent: null,
    wait: 0,
    prefill: '482',
    opener: { current: null },
    onClose: () => undefined,
    onVerify: () => Promise.resolve(null),
    onResend: () => Promise.resolve('sent'),
    onTextInstead: null,
    ...more,
  });
}

const byId = (node: unknown, id: string) => drawn(node, (one) => one.props.testID === id)[0];

describe('a number no text can reach (sc-201615)', () => {
  beforeEach(() => {
    hook.slots = [];
    Object.assign(device, { refused: [], checked: [] });
  });

  it('keeps the code and goes to its field, raising no keys, once a text or a new code is refused', async () => {
    const refuses = () => Promise.resolve('refused' as const);
    const screen = draw({ onResend: refuses, onTextInstead: refuses });

    for (const [id, times] of [
      ['account.verify.text', 1],
      ['account.verify.resend', 2],
    ] as const) {
      (byId(screen, id)?.props.onPress as () => void)();
      await vi.waitFor(() => expect(device.refused).toHaveLength(times));
    }
    expect(device.refused).toEqual([codeField(), codeField()]);
    expect(hook.slots[4]).toEqual({ current: '482' });
    expect(hook.slots[0]).toMatchObject({ value: 0 });
  });

  it('says WhatsApp failed in the lead’s place, with Use a different number', () => {
    const onUseAnother = vi.fn();
    const failed = draw({ undelivered: 'WhatsApp failed', onUseAnother });

    expect(drawn(failed, (one) => one.props.message === 'WhatsApp failed')).toHaveLength(1);
    expect(drawn(failed, (one) => one.props.text === 'We sent a code')).toEqual([]);
    (byId(failed, 'account.verify.another')?.props.onPress as () => void)();
    expect(onUseAnother).toHaveBeenCalledOnce();
    expect(byId(draw({ onUseAnother }), 'account.verify.another')).toBeUndefined();
  });
});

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
