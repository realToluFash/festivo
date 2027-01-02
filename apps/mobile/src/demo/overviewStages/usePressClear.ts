import { type RefObject, createContext, useCallback, useContext, useMemo, useRef } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent, ViewInstance } from 'react-native';

import { useWindowOrigin } from '../../components/Screen.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { underFade } from './overviewStagesFit.ts';

type Covered = (event: GestureResponderEvent, tall: number) => boolean;

export const UnderFade = createContext<Covered>(() => false);

/** A button any part of which is under the fade takes no press, and a drag there scrolls. A screen reader presses the middle of what it is on, wherever that is. */
function useCovered(foot: RefObject<number>, fade: number) {
  const reader = useScreenReaderOn();

  return useCallback<Covered>(
    ({ nativeEvent }, tall) =>
      !reader &&
      underFade({
        bottom: nativeEvent.pageY - nativeEvent.locationY + tall,
        fade: foot.current - fade,
      }),
    [reader, foot, fade],
  );
}

/** A page that runs on under a fade at its foot. */
export function useFadedFoot(frame: RefObject<ViewInstance | null>, fade: number) {
  const foot = useRef(Infinity);
  const origin = useWindowOrigin();
  const onLaid = useCallback(
    () =>
      frame.current?.measureInWindow((_x, top, _wide, tall) => {
        foot.current = top + tall - origin;
      }),
    [frame, origin],
  );

  return { onLaid, covered: useCovered(foot, fade) };
}

/** A window of its own with the fade at its foot: a touch in it is told from its own top. */
export function useFadedWindow(fade: number) {
  const foot = useRef(Infinity);
  const onLaid = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    foot.current = nativeEvent.layout.height;
  }, []);

  return { onLaid, covered: useCovered(foot, fade) };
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
