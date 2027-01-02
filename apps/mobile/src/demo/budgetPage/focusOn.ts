import { Platform, type ViewInstance } from 'react-native';

import { moveKeysBack } from '../../components/screenReaderFocus.ts';

interface InBrowser {
  focus: (how: { preventScroll: boolean }) => void;
}

/** A browser has no screen reader's focus of its own: there the keyboard's goes, and is read. */
export function focusOn(view: ViewInstance | null): void {
  if (view == null || !view.isConnected) return;
  if (Platform.OS === 'web') (view as unknown as InBrowser).focus({ preventScroll: true });
  else moveKeysBack(view);
}
