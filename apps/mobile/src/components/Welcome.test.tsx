// @vitest-environment jsdom
import { act, createContext, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import DemoRedeem from '../../app/demo/redeem.tsx';
import DemoUnreachable from '../../app/demo/unreachable.tsx';
import Unreachable from '../../app/unreachable.tsx';
import { useLayout } from '../layout/useLayout.ts';
import { holdsSession } from '../tokens.ts';
import { Welcome } from './Welcome.tsx';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-haptics', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en' }] }));
vi.mock('expo-router', () => ({
  router: {},
  useFocusEffect: vi.fn(),
  useLocalSearchParams: () => ({ state: 'welcome' }),
}));
vi.mock('expo-status-bar', () => ({ setStatusBarStyle: vi.fn() }));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../signupClosed.ts', () => ({ openSignup: vi.fn() }));
vi.mock('../tokens.ts', () => ({ holdsSession: vi.fn(async () => false) }));
vi.mock('../unreachable.ts', () => ({
  retry: () => ({ stop: vi.fn() }),
}));
vi.mock('../steps/Lines.tsx', () => ({ DemoOnly: () => null }));

// The other Redeem steps import native controls that Welcome never renders.
vi.mock('../demo/DemoScreen.tsx', () => ({}));
vi.mock('../demo/PasteCode.tsx', () => ({}));
vi.mock('../demo/doorCode/HoldItUp.tsx', () => ({}));
vi.mock('../demo/doorCode/Inside.tsx', () => ({}));
vi.mock('../steps/InsideField.tsx', () => ({}));
vi.mock('./CountryPicker.tsx', () => ({}));
vi.mock('./EventThumb.tsx', () => ({}));
vi.mock('./Field.tsx', () => ({}));

vi.mock('react-native', () => ({
  AccessibilityInfo: { isScreenReaderEnabled: async () => false, addEventListener: vi.fn() },
  codegenNativeCommands: () => ({}),
  Platform: { OS: 'android', select: (platforms: { android?: unknown }) => platforms.android },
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
vi.mock('./Buttons.tsx', () => ({
  PrimaryButton: () => null,
  QuietButton: () => null,
  SecondaryButton: () => null,
}));
vi.mock('./Cover.tsx', () => ({
  Cover: () => null,
  OnCover: createContext(false),
  useWordsBox: () => ({}),
}));
vi.mock('./LegalLinks.tsx', () => ({ LegalLinks: () => null }));
vi.mock('./OneHeight.tsx', () => ({
  OneHeight: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./ProviderSignIn.tsx', () => ({
  ProviderButton: () => null,
  ProviderButtons: () => null,
}));
vi.mock('./ReadOut.tsx', () => ({
  useReadOut: vi.fn(),
  useSendingWords: () => vi.fn(),
}));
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

it.each([
  ['Welcome', Welcome],
  ['Cannot reach Soirely', Unreachable],
  ['the Cannot reach Soirely demo', DemoUnreachable],
  ['the door-code Welcome demo', DemoRedeem],
])('keeps the Language sheet state when %s rotates', async (_, Screen) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const portrait = { kind: 'tabletPortrait', width: 800, height: 1200 } as const;
  const landscape = { kind: 'tabletLandscape', width: 1200, height: 800 } as const;
  const draw = async (layout: typeof portrait | typeof landscape) => {
    vi.mocked(useLayout).mockReturnValue(layout);
    await act(async () => root.render(<Screen />));
  };
  const trigger = () => host.querySelector<HTMLButtonElement>('[data-testid="language.open"]')!;
  const sheet = () => host.querySelector('[data-testid="language.sheet"]');
  const selection = () =>
    sheet()?.querySelector('[data-selected="true"]')?.getAttribute('data-testid');

  try {
    await draw(portrait);
    const portraitTrigger = trigger();
    act(() => portraitTrigger.click());
    const openSheet = sheet();
    expect(openSheet).not.toBeNull();
    expect(selection()).toBe('language.en');

    await draw(landscape);
    expect(trigger()).not.toBe(portraitTrigger);
    expect(sheet()).toBe(openSheet);
    expect(selection()).toBe('language.en');

    await draw(portrait);
    expect(sheet()).toBe(openSheet);
    expect(selection()).toBe('language.en');
    expect(
      Array.from(sheet()!.querySelectorAll('[data-selected]'), (row) =>
        row.getAttribute('data-testid'),
      ),
    ).toEqual(['language.en', 'language.es', 'language.fr', 'language.pt']);

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="language.done"]')!.click());
    expect(sheet()).toBeNull();

    await draw(landscape);
    expect(sheet()).toBeNull();
    await draw(portrait);
    expect(sheet()).toBeNull();

    act(() => trigger().click());
    expect(selection()).toBe('language.en');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('keeps the outage frame mounted when the session check finds a signed-out user', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const session = Promise.withResolvers<boolean>();
  vi.mocked(holdsSession).mockReturnValueOnce(session.promise);
  vi.mocked(useLayout).mockReturnValue({ kind: 'tabletPortrait', width: 800, height: 1200 });

  try {
    await act(async () => root.render(<Unreachable />));
    const frame = host.querySelector('main');
    expect(frame).not.toBeNull();
    expect(host.querySelector('[data-testid="language.open"]')).toBeNull();

    await act(async () => session.resolve(false));

    expect(host.querySelector('main')).toBe(frame);
    expect(host.querySelector('[data-testid="language.open"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
