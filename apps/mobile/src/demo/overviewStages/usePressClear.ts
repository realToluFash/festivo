import { type RefObject, createContext, useCallback, useContext, useMemo, useRef } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent, ViewInstance } from 'react-native';

import { useWindowOrigin } from '../../components/Screen.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { underFade } from './overviewStagesFit.ts';

type Covered = (event: GestureResponderEvent, tall: number) => boolean;

export const UnderFade = createContext<Covered>(() => false);

/** A page that runs on under a fade at its foot: a button any part of which is under it takes no press, and a drag there scrolls. A screen reader presses the middle of what it is on, wherever that is. */
export function useFadedFoot(frame: RefObject<ViewInstance | null>, fade: number) {
  const foot = useRef(Infinity);
  const reader = useScreenReaderOn();
  const origin = useWindowOrigin();
  const onLaid = useCallback(
    () =>
      frame.current?.measureInWindow((_x, top, _wide, tall) => {
        foot.current = top + tall;
      }),
    [frame],
  );
  const covered = useCallback<Covered>(
    ({ nativeEvent }, tall) =>
      !reader &&
      underFade({
        bottom: nativeEvent.pageY - nativeEvent.locationY + tall,
        fade: foot.current - origin - fade,
      }),
    [reader, origin, fade],
  );

  return { onLaid, covered };
}

/** For the view around a button whose own children take no touches, so a touch is told from the button's top. */
export function usePressClear() {
  const covered = useContext(UnderFade);
  const tall = useRef(0);

  return useMemo(
    () => ({
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        tall.current = nativeEvent.layout.height;
      },
      onStartShouldSetResponderCapture: (event: GestureResponderEvent) =>
        covered(event, tall.current),
    }),
    [covered],
  );
}
