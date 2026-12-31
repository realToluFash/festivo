import { useState } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';

/** For a scroll view that may hold only words. Android's Tab stops on one that can scroll, so there it scrolls only while its words overflow (sc-222529). */
export function useScrollsIfTall() {
  const [room, setRoom] = useState(0);
  const [inside, setInside] = useState(0);

  return {
    // Native rounds the two heights apart by up to a point.
    scrollEnabled: Platform.OS !== 'android' || inside > room + 1,
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.height),
    onContentSizeChange: (_width: number, height: number) => setInside(height),
  };
}
