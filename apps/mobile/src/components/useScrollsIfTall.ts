import { useState } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';

import { useScreenReaderOn } from './screenReaderFocus.ts';

/** For a scroll view that may hold only words. Android's Tab stops on one that can scroll, so there it scrolls only while its words overflow (sc-222529). With TalkBack on it always can: a scroll view that is off drops TalkBack's hovers, and touch finds nothing inside it (sc-199322). */
export function useScrollsIfTall() {
  const [room, setRoom] = useState(0);
  const [inside, setInside] = useState(0);
  const reader = useScreenReaderOn();

  return {
    // Native rounds the two heights apart by up to a point.
    scrollEnabled: Platform.OS !== 'android' || reader || inside > room + 1,
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.height),
    onContentSizeChange: (_width: number, height: number) => setInside(height),
  };
}
