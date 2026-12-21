import { type ReactNode, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native';

import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PushFinished } from './pushFinished.ts';
import { traceConversationLanding } from './traceConversationLanding.ts';

/** A page pushed over the list, which stays where it was left under it: the platform's push, or a cross-fade with Reduce Motion. */
export function Pushed({
  children,
  drag,
}: {
  children: ReactNode;
  drag?: Animated.Value | undefined;
}) {
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const [shift] = useState(() => new Animated.Value(reduced ? 0 : width));
  const [shown] = useState(() => new Animated.Value(reduced ? 0 : 1));
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const run = reduced
      ? Animated.timing(shown, { toValue: 1, duration: 150, useNativeDriver: true })
      : Animated.timing(shift, {
          toValue: 0,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        });
    traceConversationLanding('push.start', { reduced });
    run.start(({ finished: completed }) => {
      traceConversationLanding('push.complete', { completed });
      if (completed) setFinished(true);
    });

    return () => run.stop();
  }, [reduced, shift, shown]);

  return (
    <Animated.View
      style={[
        styles.pushed,
        {
          opacity: shown,
          transform: [{ translateX: drag == null ? shift : Animated.add(shift, drag) }],
        },
      ]}
    >
      <PushFinished.Provider value={finished}>{children}</PushFinished.Provider>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pushed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: tokens.colorCard,
  },
});
