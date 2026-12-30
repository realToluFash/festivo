import { type ReactNode, useLayoutEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { useReducedMotionSetting } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PushFinished } from './pushFinished.ts';

interface PushedProps {
  children: ReactNode;
  drag?: Animated.Value | undefined;
}

export function Pushed(props: PushedProps) {
  const reduced = useReducedMotionSetting();

  return reduced == null ? null : <PagePush {...props} reduced={reduced} />;
}

function PagePush({ children, drag, reduced }: PushedProps & { reduced: boolean }) {
  const { width } = useWindowDimensions();
  const [shift] = useState(() => new Animated.Value(reduced ? 0 : width));
  const [shown] = useState(() => new Animated.Value(reduced ? 0 : 1));
  const [finished, setFinished] = useState(false);

  useLayoutEffect(() => {
    if (finished) return;

    if (reduced) shift.setValue(0);
    else shown.setValue(1);

    const run = reduced
      ? Animated.timing(shown, { toValue: 1, duration: 150, useNativeDriver: true })
      : Animated.timing(shift, {
          toValue: 0,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        });
    run.start(({ finished: completed }) => {
      if (completed) setFinished(true);
    });

    return () => run.stop();
  }, [finished, reduced, shift, shown]);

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
