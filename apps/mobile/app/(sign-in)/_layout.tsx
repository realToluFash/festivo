import { Stack, useRoute } from 'expo-router';

import { useReducedMotion } from '../../src/reducedMotion.ts';
import { openedOver, SignInOver } from '../../src/steps/signInOver.ts';
import { InSheet, SheetsScrollView, useStepsInSheet } from '../../src/steps/StepScreen.tsx';
import { tokens } from '../../src/theme/tokens.ts';

/** react-native-screens sizes a formSheet's own scroll view to the whole sheet, over the bar above it: a stack of its own keeps Sign in's out of the sheet's content, as the demo's steps are (sc-67589), and a scroll view of the sheet's own is the one it finds until a screen is pushed; each step in the sheet carries its own for then, so this one is not a duplicate of those (sc-155979). Reset your password is pushed in it, inside the sheet as the demo draws it, where the keys are measured against the sheet's known place (sc-82164). */
export default function SignInLayout() {
  const reduced = useReducedMotion();
  const { key } = useRoute();
  const over = openedOver(key);
  const sheet = useStepsInSheet() && over;

  return (
    <SignInOver value={over}>
      <InSheet value={sheet}>
        <SheetsScrollView on={sheet} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: tokens.colorPage },
            ...(reduced && { animation: 'fade', animationDuration: tokens.motionBase }),
          }}
        />
      </InSheet>
    </SignInOver>
  );
}
