import { Platform } from 'react-native';

import { rememberOpener as tellTheApp } from '../../components/MomentPick.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';

type Opener = { current: ScreenReaderTarget | null };

const CARD_GONE_MS = 300;
let opener: Opener | null = null;

/** The box that opened the calendar. The app keeps its own for the clock, and does not tell which it is. */
export function rememberOpener(ref: Opener): void {
  tellTheApp(ref);
  if (Platform.OS !== 'android') opener = ref;
}

/** Read once the card has gone: an empty box is another view when the pick lands. */
export function focusOpener(): void {
  const back = opener;
  opener = null;
  setTimeout(() => moveScreenReaderFocus(back?.current ?? null), CARD_GONE_MS);
}
