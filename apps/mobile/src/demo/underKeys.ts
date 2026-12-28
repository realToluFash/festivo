import { Platform } from 'react-native';

import { useKeysUp } from '../components/keyboardWatch.ts';

/** In Expo Go on Android the window ends at the keys' top, so what stands at the page's foot would stand on them; a built app and iOS draw the keys over it. */
export function useStepsAsideForKeys(): boolean {
  return useKeysUp() && Platform.OS === 'android';
}
