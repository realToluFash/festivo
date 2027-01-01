import '../src/intl.ts';
import { loadAsync } from 'expo-font';
import { DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { type ReactElement, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setStatusBarStyle } from 'expo-status-bar';

import { navigatorReady } from '../src/api.ts';
import { showPushInForeground } from '../src/appPush.ts';
import { HostedDeletion } from '../src/components/DeleteAccount.tsx';
import { LandingToast } from '../src/components/LandingToast.tsx';
import { WindowOrigin } from '../src/components/Screen.tsx';
import { TurnHold } from '../src/components/TurnHold.tsx';
import { opensOver } from '../src/steps/signInOver.ts';
import { useStepsInSheet } from '../src/steps/StepScreen.tsx';
import { Text } from '../src/components/Text.tsx';
import { UpdateGate } from '../src/components/UpdateRequired.tsx';
import { initI18n } from '../src/i18n/index.ts';
import { loadInstallId } from '../src/installId.ts';
import { startAfresh } from '../src/newInstall.ts';
import { useReducedMotion } from '../src/reducedMotion.ts';
import { useRereadOnMoves } from '../src/rereadOnMoves.ts';
import { loadBoldText } from '../src/theme/boldText.ts';
import { FONT_FACES, facesLoaded } from '../src/theme/fonts.ts';
import { tokens } from '../src/theme/tokens.ts';
import { ScreenWindow } from '../src/layout/ScreenWindow.tsx';
import { useLayout } from '../src/layout/useLayout.ts';
import { startZoneCities } from '../src/zoneCities.ts';

void SplashScreen.preventAutoHideAsync();
showPushInForeground();

/**
 * The root. Localisation, the bundled faces, the phone's Bold text, and the install identifier every sign-in carries, are awaited before anything renders, behind the splash.
 *
 * Rendering first and translating afterwards shows a French reader a flash of
 * English, which is brief and reads as a broken product rather than as loading.
 * So this gate is deliberate, and the thing behind it is a spinner rather than
 * a half-translated screen. A face that fails to load leaves the platform font.
 */
export default function RootLayout() {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const reduced = useReducedMotion();
  const sheet = useStepsInSheet();
  const phone = useLayout().kind === 'phone';
  useRereadOnMoves();
  const [message, setMessage] = useState('');

  // Never a <StatusBar>: this layout renders again on a turn, and the component then puts its own style over the one the screen in front set (sc-224236).
  useEffect(() => setStatusBarStyle('dark'), []);

  useEffect(() => {
    let live = true;

    Promise.all([
      initI18n().then(startZoneCities),
      loadInstallId().then((newInstall) => startAfresh(newInstall)),
      loadAsync(FONT_FACES).then(facesLoaded, (error: unknown) => {
        console.warn('A bundled face did not load, so the platform font draws:', error);
      }),
      loadBoldText().catch(() => {}),
    ])
      .then(() => {
        if (live) setState('ready');
      })
      .catch((error: unknown) => {
        // In English, deliberately: this is the one failure that happens before
        // there is a translator to render it with.
        if (live) {
          setMessage(error instanceof Error ? error.message : String(error));
          setState('failed');
        }
      });

    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (state !== 'loading') void SplashScreen.hideAsync();
    if (state === 'ready') navigatorReady();
  }, [state]);

  if (state === 'loading') {
    return (
      <View style={styles.page}>
        <ActivityIndicator />
      </View>
    );
  }

  if (state === 'failed') {
    return (
      <View style={[styles.page, styles.failed]}>
        <Text weight="medium">Soirely could not start</Text>
        <Text muted>{message}</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider style={styles.root}>
      <TurnHold />
      {/* No header: every screen is built on `Screen`, which owns its own
          insets. A native header plus a safe-area wrapper double-pads the top,
          and the result is a gap nobody can find the source of. */}
      <ThemeProvider value={theme}>
        <WindowOrigin>
          <UpdateGate>
            <Stack
              {...(Platform.OS === 'android' && { screenLayout: inScreenWindow })}
              screenOptions={{
                headerShown: false,
                ...(reduced && { animation: 'fade', animationDuration: tokens.motionBase }),
              }}
            >
              <Stack.Screen
                name="sign-up-closed"
                options={sheet ? { presentation: 'formSheet' } : {}}
              />
              {/* On an iPad, email sign-in opens as a sheet over welcome and rises with the keys (sc-29076). Otherwise no presentation: Reset your password, opened from a step shown as a modal, would be a card pushed behind it (sc-82164). */}
              <Stack.Screen
                name="(sign-in)"
                options={({ route }) =>
                  sheet && route.key != null && opensOver(route.key)
                    ? { presentation: 'formSheet' }
                    : {}
                }
              />
              {/* On a tablet Search is a palette over the page it was opened from (sc-39534). */}
              <Stack.Screen
                name="search"
                options={
                  phone
                    ? {}
                    : { presentation: 'transparentModal', animation: 'fade', gestureEnabled: false }
                }
              />
              {/* A reminder's Due now is a sheet over the screen that was open when its push or bell item was tapped (sc-102309). */}
              <Stack.Screen
                name="due/[reminderId]"
                options={{ presentation: 'transparentModal', animation: 'none' }}
              />
            </Stack>
            <LandingToast />
            <HostedDeletion />
          </UpdateGate>
        </WindowOrigin>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function inScreenWindow({ route, children }: { route: { key: string }; children: ReactElement }) {
  return <ScreenWindow routeKey={route.key}>{children}</ScreenWindow>;
}

// The splash, these views, the stack's container and every screen's card share the page colour, so no navigator grey shows between them (sc-13257).
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: tokens.colorPage } };

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorPage,
  },
  failed: { padding: 24 },
  root: { flex: 1, backgroundColor: tokens.colorPage },
});
