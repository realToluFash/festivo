// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  platform: { OS: 'android' },
  say: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    addEventListener: () => ({ remove: () => undefined }),
    announceForAccessibility: native.say,
    announceForAccessibilityWithOptions: native.say,
  },
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ fontScale: 1 }),
  Pressable: () => null,
  View: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
vi.mock('./Screen.tsx', () => ({
  AnswerInView: ({ children }: { children?: ReactNode }) => children,
  useFocusOnAnswer: () => ({}),
}));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
}));
vi.mock('../theme/boldText.ts', () => ({}));
vi.mock('./keyboardWatch.ts', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./UnseenName.tsx', () => ({ UnseenName: () => null }));
vi.mock('./useOpenedFocus.ts', () => ({}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const { Field } = await import('./Field.tsx');

it.each(['android', 'ios'])('reads the same field refusal once per failed submit on %s', (os) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  native.platform.OS = os;
  native.say.mockClear();
  const root = createRoot(document.createElement('div'));
  const error = 'Wrong password';

  function render(errorAttempt: object) {
    act(() =>
      // eslint-disable-next-line react/no-children-prop -- Field requires children in its createElement props.
      root.render(createElement(Field, { label: 'Password', error, errorAttempt, children: null })),
    );
    act(() => vi.advanceTimersByTime(10_000));
  }

  try {
    const first = {};
    render(first);
    expect(native.say).toHaveBeenCalledTimes(1);
    render(first);
    expect(native.say).toHaveBeenCalledTimes(1);
    render({});
    expect(native.say).toHaveBeenCalledTimes(2);
    expect(native.say.mock.calls.map(([words]) => words)).toEqual([error, error]);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it.each([
  { help: '', expected: [] },
  { help: ['', 'Saved as +2348031112222', ''], expected: ['Saved as +2348031112222'] },
])('renders only nonempty field help for $help', ({ help, expected }) => {
  const markup = renderToStaticMarkup(
    // eslint-disable-next-line react/no-children-prop -- Field requires children in its createElement props.
    createElement(Field, { label: 'Mobile number', help, children: null }),
  );
  const container = document.createElement('div');
  container.innerHTML = markup;

  expect(Array.from(container.querySelectorAll('span'), (line) => line.textContent)).toEqual([
    'Mobile number',
    ...expected,
  ]);
});
