import { useSafeAreaFrame } from 'react-native-safe-area-context';

import { classifyLayout, type LayoutKind } from './classify.ts';

/** From the whole frame: Android's window leaves its navigation bar out. */
export function useLayout(): { kind: LayoutKind } {
  return { kind: classifyLayout(useSafeAreaFrame()) };
}
