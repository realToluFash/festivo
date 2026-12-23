// @vitest-environment jsdom
import { act, createContext, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type { LanguageSheetWords } from '../../components/LanguageSheetBody.tsx';
import { DemoLanguageChoice } from './LanguageSheet.tsx';

const layout = vi.hoisted(() => ({ kind: 'tabletPortrait' }));

vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => layout }));
vi.mock('react-native', () => ({
  Pressable: ({
    testID,
    onPress,
    children,
  }: {
    testID: string;
    onPress: () => void;
    children: ReactNode;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Path: () => null,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { getFixedT: (locale: string) => (key: string) => `${locale}:${key}` },
  }),
}));
vi.mock('../../accountLanguage.ts', () => ({ chooseLanguage: vi.fn() }));
vi.mock('../../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../../components/Cover.tsx', () => ({ OnCover: createContext(false) }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../components/Sheet.tsx', () => ({
  Sheet: ({
    open,
    turnFocusHeadingId,
    children,
  }: {
    open: boolean;
    turnFocusHeadingId?: string;
    children: ReactNode;
  }) => (open ? <section data-turn-focus-heading={turnFocusHeadingId}>{children}</section> : null),
}));
vi.mock('../../components/LanguageSheetBody.tsx', () => ({
  LANGUAGE_HEADING_ID: 'language.heading',
  LanguageSheetBody: ({
    words,
    current,
    onChoose,
    onClose,
  }: {
    words: LanguageSheetWords;
    current: string;
    onChoose: (code: string) => void;
    onClose: () => void;
  }) => (
    <>
      <h1 id="language.heading">{words.title}</h1>
      <p>{words.line}</p>
      <output>{current}</output>
      <button onClick={() => onChoose('fr')}>Français</button>
      <button onClick={onClose}>{words.done}</button>
    </>
  ),
}));

it('keeps the same sheet and selected language when the demo replaces the trigger layout', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const draw = (layout: 'main' | 'aside') => {
    const Layout = layout;
    act(() => {
      root.render(
        <DemoLanguageChoice renderWithTrigger={(trigger) => <Layout>{trigger}</Layout>} />,
      );
    });
  };
  const trigger = () => host.querySelector<HTMLButtonElement>('[data-testid="language.open"]')!;
  const sheet = () => host.querySelector('section');
  const selected = () => host.querySelector('output')?.textContent;

  try {
    draw('main');
    const portraitTrigger = trigger();
    act(() => portraitTrigger.click());
    const englishSheet = sheet();
    expect(englishSheet).not.toBeNull();
    expect(selected()).toBe('en');
    draw('aside');
    expect(trigger()).not.toBe(portraitTrigger);
    expect(sheet()).toBe(englishSheet);
    draw('main');
    expect(sheet()).toBe(englishSheet);
    expect(selected()).toBe('en');

    act(() => sheet()?.querySelector('button')?.click());
    expect(sheet()).toBeNull();
    expect(trigger().textContent).toBe('Français');
    act(() => trigger().click());
    const frenchSheet = sheet();
    draw('aside');
    expect(sheet()).toBe(frenchSheet);
    expect(selected()).toBe('fr');
    expect(sheet()?.querySelector('h1')?.textContent).toBe('fr:language.label');

    act(() => sheet()?.querySelector<HTMLButtonElement>('button:last-child')?.click());
    expect(sheet()).toBeNull();
    draw('main');
    expect(sheet()).toBeNull();
    expect(trigger().textContent).toBe('Français');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('takes the line out of the open sheet on a turn, in English and French', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const turn = (kind: 'tabletPortrait' | 'tabletLandscape') => {
    layout.kind = kind;
    act(() => {
      root.render(
        <DemoLanguageChoice state="languageLineGoes" renderWithTrigger={(trigger) => trigger} />,
      );
    });
  };
  const open = () =>
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="language.open"]')?.click());
  const line = () => host.querySelector('section p')?.textContent;

  try {
    turn('tabletPortrait');
    open();
    expect(host.querySelector('section')?.dataset.turnFocusHeading).toBe(
      host.querySelector('h1')?.id,
    );
    expect(line()).toBe('en:language.follows');
    turn('tabletLandscape');
    expect(line()).toBe('');
    turn('tabletPortrait');
    expect(line()).toBe('en:language.follows');

    act(() => host.querySelector<HTMLButtonElement>('section button')?.click());
    open();
    expect(line()).toBe('fr:language.follows');
    turn('tabletLandscape');
    expect(line()).toBe('');
    expect(host.querySelector('h1')?.textContent).toBe('fr:language.label');
  } finally {
    act(() => root.unmount());
    layout.kind = 'tabletPortrait';
    vi.unstubAllGlobals();
  }
});
