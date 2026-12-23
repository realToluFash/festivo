// @vitest-environment jsdom
import { act, createContext, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { useLayout } from '../layout/useLayout.ts';
import { Welcome } from './Welcome.tsx';

vi.mock('expo-router', () => ({
  router: {},
  useFocusEffect: vi.fn(),
  useLocalSearchParams: () => ({}),
}));
vi.mock('expo-status-bar', () => ({ setStatusBarStyle: vi.fn() }));
vi.mock('react-native', () => ({
  Pressable: ({
    accessibilityState,
    children,
    onPress,
    testID,
  }: {
    accessibilityState?: { selected: boolean };
    children: ReactNode;
    onPress: () => void;
    testID: string;
  }) => (
    <button data-testid={testID} data-selected={accessibilityState?.selected} onClick={onPress}>
      {children}
    </button>
  ),
  ScrollView: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ ...useLayout(), fontScale: 1 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('../accountLanguage.ts', () => ({ chooseLanguage: vi.fn() }));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: vi.fn() }));
vi.mock('../steps/signInOver.ts', () => ({ signInOver: vi.fn() }));
vi.mock('./Brand.tsx', () => ({ Brand: () => null }));
vi.mock('./Buttons.tsx', () => ({ PrimaryButton: () => null, QuietButton: () => null }));
vi.mock('./Cover.tsx', () => ({
  Cover: () => null,
  OnCover: createContext(false),
  useWordsBox: () => ({}),
}));
vi.mock('./LegalLinks.tsx', () => ({ LegalLinks: () => null }));
vi.mock('./OneHeight.tsx', () => ({
  OneHeight: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./ProviderSignIn.tsx', () => ({ ProviderButtons: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./Sheet.tsx', () => ({
  Sheet: ({ children, open, testID }: { children: ReactNode; open: boolean; testID: string }) =>
    open ? <section data-testid={testID}>{children}</section> : null,
  SheetScrollView: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => children,
  TitleCap: createContext(null),
}));
vi.mock('./Title.tsx', () => ({
  MeasuredWords: () => null,
  Title: ({ children }: { children: ReactNode }) => <h1>{children}</h1>,
}));

it('keeps the open Language sheet and its English selection when signed-out Welcome rotates', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const portrait = { kind: 'tabletPortrait', width: 800, height: 1200 } as const;
  const landscape = { kind: 'tabletLandscape', width: 1200, height: 800 } as const;
  const draw = (layout: typeof portrait | typeof landscape) => {
    vi.mocked(useLayout).mockReturnValue(layout);
    act(() => root.render(<Welcome />));
  };
  const trigger = () => host.querySelector<HTMLButtonElement>('[data-testid="language.open"]')!;
  const sheet = () => host.querySelector('[data-testid="language.sheet"]');
  const selection = () =>
    sheet()?.querySelector('[data-selected="true"]')?.getAttribute('data-testid');

  try {
    draw(portrait);
    const portraitTrigger = trigger();
    act(() => portraitTrigger.click());
    const openSheet = sheet();
    expect(openSheet).not.toBeNull();
    expect(selection()).toBe('language.en');

    draw(landscape);
    expect(trigger()).not.toBe(portraitTrigger);
    expect(sheet()).toBe(openSheet);
    expect(selection()).toBe('language.en');

    draw(portrait);
    expect(sheet()).toBe(openSheet);
    expect(selection()).toBe('language.en');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
