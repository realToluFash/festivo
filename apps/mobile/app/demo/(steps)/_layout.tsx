import { Stack } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import { useContext } from 'react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { InSheet, useStepsInSheet } from '../../../src/demo/DemoScreen.tsx';
import { SheetsScrollView } from '../../../src/steps/StepScreen.tsx';
import { DemoInSheet, stepInsets } from '../../../src/demo/stackedSheet/stackedSheet.ts';
import { useReducedMotion } from '../../../src/reducedMotion.ts';
import { tokens } from '../../../src/theme/tokens.ts';

/** Where Back would leave the account, the bar says Sign out, and the back swipe is off. */
const NO_SWIPE = ['organisation', 'apple', 'invited', 'mobile', 'waiting', 'ending', 'tfa-again'];

export default function StepsLayout() {
  const reduced = useReducedMotion();
  // First in the stack, as a link straight to a step leaves them, iOS shows the steps full screen.
  const below = useNavigationState((state) => state.routes[0]?.name !== '(steps)');
  const sheet = useStepsInSheet() && below;
  const insets = useSafeAreaInsets();
  const stacked = useContext(DemoInSheet) && sheet;

  return (
    <SafeAreaInsetsContext.Provider value={stepInsets(insets, stacked)}>
      <InSheet value={sheet}>
        <SheetsScrollView on={sheet} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: tokens.colorPage },
            ...(reduced && { animation: 'fade', animationDuration: tokens.motionBase }),
          }}
        >
          {NO_SWIPE.map((name) => (
            <Stack.Screen key={name} name={name} options={{ gestureEnabled: false }} />
          ))}
        </Stack>
      </InSheet>
    </SafeAreaInsetsContext.Provider>
  );
}
