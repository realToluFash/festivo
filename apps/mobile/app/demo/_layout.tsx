import * as Linking from 'expo-linking';
import { Redirect, Stack } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { config } from '../../src/config.ts';
import { useStepsInSheet } from '../../src/demo/DemoScreen.tsx';
import { linkArrived, pagesChanged } from '../../src/demo/fromOutside.ts';
import { demoOpens } from '../../src/demo/gate.ts';
import { openedFrom } from '../../src/demo/openedFrom.ts';
import { forgetName, startAgain } from '../../src/demo/settings/savedName.ts';
import { DemoInSheet, heldInSheet } from '../../src/demo/stackedSheet/stackedSheet.ts';
import { useLayout } from '../../src/layout/useLayout.ts';
import { useReducedMotion } from '../../src/reducedMotion.ts';
import { tokens } from '../../src/theme/tokens.ts';

/** The designs, working on sample data: only in development, QA and phone builds. */
export default function DemoLayout() {
  const reduced = useReducedMotion();
  const sheet = useStepsInSheet();
  const phone = useLayout().kind === 'phone';
  const { height: windowHeight } = useWindowDimensions();
  const [frameHeight, setFrameHeight] = useState(0);
  const inSheet = heldInSheet(frameHeight, windowHeight);

  // Welcome keeps its light clock under what opens over it, and a demo opened by link is no sheet of its own.
  useLayoutEffect(() => setStatusBarStyle('dark'), []);

  useEffect(() => {
    forgetName();
    const link = Linking.addEventListener('url', ({ url }) => {
      linkArrived(url, openedFrom.pages());
      startAgain();
    });

    return () => link.remove();
  }, []);

  if (!demoOpens(config.environment)) return <Redirect href="/" />;

  return (
    <View
      style={styles.whole}
      onLayout={(event) => setFrameHeight(event.nativeEvent.layout.height)}
    >
      <DemoInSheet value={inSheet}>
        <Stack
          screenListeners={{ state: ({ data }) => pagesChanged(data.state.routes) }}
          screenOptions={{
            headerShown: false,
            ...(reduced && { animation: 'fade', animationDuration: tokens.motionBase }),
          }}
        >
          <Stack.Screen name="(steps)" options={{ presentation: sheet ? 'formSheet' : 'card' }} />
          <Stack.Screen name="today" options={{ gestureEnabled: false }} />
          <Stack.Screen name="legal-link" options={{ presentation: 'modal' }} />
          <Stack.Screen
            name="search"
            options={
              phone
                ? {}
                : { presentation: 'transparentModal', animation: 'fade', gestureEnabled: false }
            }
          />
        </Stack>
      </DemoInSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
});
