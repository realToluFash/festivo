import { type ReactNode, useLayoutEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { useReducedMotionSetting } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PushFinished } from './pushFinished.ts';

interface PushedProps {
  children: ReactNode;
  drag?: Animated.Value | undefined;
  /** Drawn at once where the page under it stood, with no slide or fade; read as it mounts. */
  inPlace?: boolean;
  /** On screen, so what it covers may change unseen. */
  onDrawn?: () => void;
}

export function Pushed(props: PushedProps) {
  const reduced = useReducedMotionSetting();
  const [inPlace] = useState(props.inPlace === true);

  return reduced == null && !inPlace ? null : (
    <PagePush {...props} inPlace={inPlace} reduced={reduced ?? false} />
  );
}

function PagePush({
  children,
  drag,
  inPlace = false,
  onDrawn,
  reduced,
}: PushedProps & { reduced: boolean }) {
  const { width } = useWindowDimensions();
  const [shift] = useState(() => new Animated.Value(reduced || inPlace ? 0 : width));
  const [shown] = useState(() => new Animated.Value(reduced && !inPlace ? 0 : 1));
  const [finished, setFinished] = useState(inPlace);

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
      onLayout={onDrawn}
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
