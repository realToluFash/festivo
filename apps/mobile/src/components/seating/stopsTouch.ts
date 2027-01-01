import { Platform } from 'react-native';

import { useScreenReaderOn } from '../screenReaderFocus.ts';

/** For `focusable` on a view drawn over the room or the list: Android offers TalkBack's touch to each view under the finger until a clickable one takes it, and `focusable` makes a view clickable. */
export function useStopsTouch(): boolean {
  return useScreenReaderOn() && Platform.OS === 'android';
}
