import { type RefObject, useCallback, useRef } from 'react';
import type { GestureResponderEvent, ViewInstance } from 'react-native';

import { useWindowOrigin } from '../../components/Screen.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { FOOT_FADE } from './footFade.ts';

export type TakesPress = (event: GestureResponderEvent) => boolean;

/** A phone's list runs on under the tab bar, where a row is only seen through the fade: from there it scrolls and nothing in it is pressed. A screen reader presses the middle of what it is on, wherever that is. Goes on what the list scrolls: on a view around the list it stops the scrolling too. */
export function usePressEnds(
  frame: RefObject<ViewInstance | null>,
  fades: boolean,
  /** Takes the rest of a repeated tap too. */
  tapGoesOn: () => boolean,
) {
  const ends = useRef(Infinity);
  const reader = useScreenReaderOn();
  const origin = useWindowOrigin();
  const onLaid = useCallback(
    () =>
      frame.current?.measureInWindow((_x, top, _wide, tall) => {
        ends.current = top + tall - FOOT_FADE;
      }),
    [frame],
  );

  return {
    onLaid,
    /** How far over the foot the list ends while a screen reader is on: VoiceOver scrolls what it goes to only as far as the list's own end. */
    endsOver: fades && reader ? FOOT_FADE : 0,
    takesPress: ({ nativeEvent }: GestureResponderEvent) =>
      tapGoesOn() || (fades && !reader && nativeEvent.pageY >= ends.current - origin),
  };
}
