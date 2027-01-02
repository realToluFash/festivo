import { loadAsync } from 'expo-font';
import { DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FONT_FACES } from '../src/kit/fonts.ts';
import { WindowOrigin } from '../src/kit/keyboard.ts';
import { useReducedMotion } from '../src/kit/motion.ts';
import { SheetHost } from '../src/kit/Sheet.tsx';
import { LOOK } from '../src/look/look.ts';

void SplashScreen.preventAutoHideAsync();

const THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: LOOK.page } };

export default function RootLayout() {
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const root = useRef<ViewInstance>(null);
  const [origin, setOrigin] = useState(0);
  const measure = useCallback(() => root.current?.measureInWindow((_x, y) => setOrigin(y)), []);

  useEffect(() => {
    loadAsync(FONT_FACES)
      .catch((error: unknown) => {
        console.warn('A face did not load, so the phone’s own font draws:', error);
      })
      .finally(() => {
        setReady(true);
        void SplashScreen.hideAsync();
      });
  }, []);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View ref={root} onLayout={measure} style={styles.root}>
        <WindowOrigin value={origin}>
          <SheetHost>
            <ThemeProvider value={THEME}>
              <Stack screenOptions={{ headerShown: false, ...(reduced && { animation: 'fade' }) }}>
                {/* One route draws every screen, so Back finds a screen by its name and not by its route. */}
                <Stack.Screen
                  name="[screen]"
                  dangerouslySingular={(_, params) => `${params['screen']}.${params['of'] ?? ''}`}
                />
              </Stack>
            </ThemeProvider>
          </SheetHost>
        </WindowOrigin>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: LOOK.page } });
