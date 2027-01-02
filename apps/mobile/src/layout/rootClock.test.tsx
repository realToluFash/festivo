// @vitest-environment jsdom
import { act, type ReactNode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import RootLayout from '../../app/_layout.tsx';

const phone = vi.hoisted(() => ({ clock: '', turn: () => {} }));

vi.mock('expo-status-bar', () => {
  const setStatusBarStyle = (style: string) => {
    phone.clock = style;
  };

  return {
    setStatusBarStyle,
    // As React Native's: it writes its style again whenever it renders.
    StatusBar: ({ style }: { style: string }) => {
      useEffect(() => setStatusBarStyle(style));

      return null;
    },
  };
});
vi.mock('./useLayout.ts', async () => {
  const { useReducer } = await import('react');

  return {
    useLayout: () => {
      const [, turn] = useReducer((turns: number) => turns + 1, 0);
      phone.turn = turn;

      return { kind: 'phone' };
    },
  };
});
vi.mock('expo-router', () => ({
  DefaultTheme: { colors: {} },
  SplashScreen: { preventAutoHideAsync: vi.fn(), hideAsync: vi.fn() },
  Stack: Object.assign(() => <main />, { Screen: () => null }),
  ThemeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('react-native', () => ({
  ActivityIndicator: () => null,
  Platform: { OS: 'android' },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('expo-font', () => ({ loadAsync: async () => {} }));
vi.mock('../intl.ts', () => ({}));
vi.mock('../api.ts', () => ({ navigatorReady: vi.fn() }));
vi.mock('../appPush.ts', () => ({ showPushInForeground: vi.fn() }));
vi.mock('../components/DeleteAccount.tsx', () => ({ HostedDeletion: () => null }));
vi.mock('../components/LandingToast.tsx', () => ({ LandingToast: () => null }));
vi.mock('../components/Screen.tsx', () => ({
  WindowOrigin: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('../components/TurnHold.tsx', () => ({ TurnHold: () => null }));
vi.mock('../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('../components/UpdateRequired.tsx', () => ({
  UpdateGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('../steps/signInOver.ts', () => ({ opensOver: () => false }));
vi.mock('../steps/StepScreen.tsx', () => ({ useStepsInSheet: () => false }));
vi.mock('../i18n/index.ts', () => ({ initI18n: async () => {} }));
vi.mock('../installId.ts', () => ({ loadInstallId: async () => false }));
vi.mock('../newInstall.ts', () => ({ startAfresh: vi.fn() }));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../rereadOnMoves.ts', () => ({ useRereadOnMoves: vi.fn() }));
vi.mock('../theme/boldText.ts', () => ({ loadBoldText: async () => {} }));
vi.mock('../theme/fonts.ts', () => ({ FONT_FACES: {}, facesLoaded: vi.fn() }));
vi.mock('./ScreenWindow.tsx', () => ({ ScreenWindow: () => null }));
vi.mock('../zoneCities.ts', () => ({ startZoneCities: vi.fn() }));

it("starts with a dark clock, and a turn keeps the open screen's light one", async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const page = document.createElement('div');
  const root = createRoot(page);
  await act(async () => root.render(<RootLayout />));
  expect(page.querySelector('main')).not.toBeNull();
  expect(phone.clock).toBe('dark');

  phone.clock = 'light';
  act(() => phone.turn());
  expect(phone.clock).toBe('light');

  act(() => root.unmount());
});
