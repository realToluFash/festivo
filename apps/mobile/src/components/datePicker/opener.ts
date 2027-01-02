import { Platform } from 'react-native';

import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';

type Opener = { current: ScreenReaderTarget | null };

const CARD_GONE_MS = 300;
let opener: Opener | null = null;

/** The button that opened the picker, which gets the screen reader's focus back when the card closes (sc-22146). Kept as its ref, read once the card has gone: an empty box is replaced by the filled one, a new view, when the pick lands. iOS only, as Android's dialog has no card to close. */
export function rememberOpener(ref: Opener): void {
  if (Platform.OS !== 'android') opener = ref;
}

export function focusOpener(): void {
  const back = opener;
  opener = null;
  // The card's own view is still on screen at this point; the button answers once it has gone.
  setTimeout(() => moveScreenReaderFocus(back?.current ?? null), CARD_GONE_MS);
}
