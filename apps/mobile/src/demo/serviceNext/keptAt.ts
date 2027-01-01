import { useLayoutEffect, useMemo, useState } from 'react';
import { Animated } from 'react-native';

export interface Keeping {
  /** How far the list has gone when the lines reach its edge, and how far they then go with it. */
  edge: number;
  most: number;
}

const WHOLE = { inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' } as const;
const NEVER: Keeping = { edge: 1_000_000, most: 1 };

/** Keeps lines at a list's edge, or nowhere. Only its numbers change: a rule put in place of another as the list moves leaves the device with the first one until the next scroll. */
export function useKeptAt(y: Animated.Value | undefined, keeping: Keeping | null) {
  const { edge, most } = keeping ?? NEVER;
  const [from] = useState(() => new Animated.Value(edge));
  const [room] = useState(() => new Animated.Value(Math.max(1, most)));
  useLayoutEffect(() => {
    from.setValue(edge);
    room.setValue(Math.max(1, most));
  }, [from, room, edge, most]);

  return useMemo(() => {
    const past = Animated.subtract(y ?? 0, from);

    return {
      shift: Animated.multiply(Animated.divide(past, room).interpolate(WHOLE), room),
      lifted: past.interpolate(WHOLE),
    };
  }, [y, from, room]);
}
