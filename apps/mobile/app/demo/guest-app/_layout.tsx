import { Stack } from 'expo-router';

import { useReducedMotion } from '../../../src/reducedMotion.ts';
import { tokens } from '../../../src/theme/tokens.ts';

export default function GuestAppLayout() {
  const reduced = useReducedMotion();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        ...(reduced && { animation: 'fade', animationDuration: tokens.motionBase }),
      }}
    >
      {/* One route draws every screen, so Back to a screen finds it by its name and not by its route. */}
      <Stack.Screen
        name="[screen]"
        dangerouslySingular={(_, params) => `${params['screen']}.${params['of'] ?? ''}`}
      />
    </Stack>
  );
}
