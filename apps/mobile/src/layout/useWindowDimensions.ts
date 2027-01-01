import { createContext, use } from 'react';
import { type ScaledSize, useWindowDimensions as useLiveWindow } from 'react-native';

/** Which hook reads the window. Set once where it is provided and never swapped, as hooks may not change between renders. */
export const WindowReader = createContext<() => ScaledSize>(() => useLiveWindow());

/** React Native's `useWindowDimensions`, held on a screen another one covers. Theirs subscribes for itself, so it redraws covered screens in the middle of a turn (sc-217280). */
export function useWindowDimensions(): ScaledSize {
  const useRead = use(WindowReader);

  return useRead();
}
