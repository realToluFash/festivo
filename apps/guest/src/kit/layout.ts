import { classifyLayout, type LayoutKind } from '@soirely/domain';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

/** From the whole frame: Android's window leaves its navigation bar out. */
export function useLayout(): { kind: LayoutKind } {
  return { kind: classifyLayout(useSafeAreaFrame()) };
}
