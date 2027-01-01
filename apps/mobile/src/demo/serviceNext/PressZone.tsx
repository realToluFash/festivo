import { type ReactNode, createContext, useContext, useMemo } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { usePressedOn } from '../automaticMessages/usePressedOn.ts';

/** How long after a change a press there is taken for the rest of the tap that made it. */
export const SETTLE_MS = 500;

const Allows = createContext<() => boolean>(() => true);

/** A part of the page whose controls change under a finger. The rest of a repeated tap does nothing in it; `strict`, neither does a press that began before the change. */
export function PressZone({
  stands,
  strict = false,
  isNew = false,
  moved,
  style,
  children,
}: {
  /** Goes up by one with every change. */
  stands: number;
  strict?: boolean;
  isNew?: boolean;
  /** The part of the page that changed, by how far down the screen a finger came. */
  moved?: (pageY: number) => boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const outer = useContext(Allows);
  const { touches, pressedOn, aimed } = usePressedOn(stands, true, {
    within: SETTLE_MS,
    isNew,
    ...(moved == null ? {} : { moved }),
  });
  const allows = () => outer() && (strict ? pressedOn() === stands : aimed());

  return (
    <Allows.Provider value={allows}>
      <View {...touches} style={style}>
        {children}
      </View>
    </Allows.Provider>
  );
}

/** Runs what a press is for, or nothing where the press was meant for what stood there before. */
export function usePress(): (run: () => void) => void {
  const allows = useContext(Allows);

  return useMemo(
    () => (run) => {
      if (allows()) run();
    },
    [allows],
  );
}
