import { Platform } from 'react-native';

import { useKeysUp } from '../components/keyboardWatch.ts';

/** Whether what stands at the page's foot steps aside for the keyboard. Android ends the window at the keys' top, so it would stand on them; iOS draws the keys over it. */
export function useStepsAsideForKeys(): boolean {
  return useKeysUp() && Platform.OS === 'android';
}
