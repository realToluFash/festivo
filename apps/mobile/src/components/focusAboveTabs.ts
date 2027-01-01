import { type FocusEvent, Platform, TextInput } from 'react-native';

import { type SightScroll, bringIntoView } from './intoView.ts';
import { screenReaderNow } from './screenReaderNow.ts';
import { inWindowOver } from './viewsOut.ts';

/** `onFocus` for a scroll that runs under the phone's tab bar, `bottomInset` the bar's reach: Android scrolls a control the keyboard reaches only to the scroll view's own foot, behind the bar (sc-223541). A typed field is left to the lift above the keys, and TalkBack's focus to its own scroll, as another scroll under it moves it on. */
export function focusAboveTabs(scroll: SightScroll): ((event: FocusEvent) => void) | undefined {
  if (Platform.OS !== 'android' || (scroll.bottomInset ?? 0) === 0) return undefined;

  return ({ target }) => {
    if (typeof target !== 'object' || screenReaderNow() === true) return;
    if (target === TextInput.State.currentlyFocusedInput()) return;
    if (inWindowOver(target, scroll.ref.current?.getInnerViewRef())) return;
    bringIntoView(scroll, target, false);
  };
}
