// @vitest-environment jsdom
import type { OrganisationEvent } from '@soirely/api-client';
import { THANK_YOU_MOST } from '@soirely/domain';
import { act, createElement, type ReactNode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const refused = vi.fn();

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../api.ts', () => ({}));
vi.mock('../i18n/index.ts', () => ({}));
vi.mock('./AlertLine.tsx', () => ({}));
vi.mock('./Field.tsx', () => ({
  FieldError: ({ attempt }: { attempt: unknown }) => {
    useEffect(() => {
      refused(attempt);
    }, [attempt]);
    return createElement('p', null, 'Too long');
  },
  TextField: ({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) =>
    createElement('textarea', {
      value,
      onInput: (event) => onChangeText((event.currentTarget as HTMLTextAreaElement).value),
    }),
}));
vi.mock('./settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('./Summary.tsx', () => ({
  FocusedScreen: ({ children, verb }: { children: ReactNode; verb: { onPress: () => void } }) =>
    createElement('section', null, children, createElement('button', { onClick: verb.onPress })),
}));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children?: ReactNode }) => children }));
vi.mock('./useLeaveAsk.ts', () => ({ useLeaveAsk: () => ({}) }));

const { ThankYouScreen } = await import('./ThankYou.tsx');

it('keeps the thank-you refusal on the same attempt while trimming an over-limit note', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    act(() =>
      root.render(
        createElement(ThankYouScreen, {
          event: { id: 'event', thankYou: null } as OrganisationEvent,
          open: true,
          opener: { current: null },
          onClose: vi.fn(),
          onChange: vi.fn(),
          onSaid: vi.fn(),
        }),
      ),
    );
    const field = container.querySelector('textarea')!;
    const save = container.querySelector('button')!;
    const type = (length: number) => {
      act(() => {
        field.value = 'a'.repeat(length);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    type(THANK_YOU_MOST + 2);
    act(() => save.click());
    expect(refused).toHaveBeenCalledTimes(1);
    type(THANK_YOU_MOST + 1);
    expect(container.querySelector('p')?.textContent).toBe('Too long');
    expect(refused).toHaveBeenCalledTimes(1);
    act(() => save.click());
    expect(refused).toHaveBeenCalledTimes(2);
    type(THANK_YOU_MOST);
    expect(container.querySelector('p')).toBeNull();
    expect(refused).toHaveBeenCalledTimes(2);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
