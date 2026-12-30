import { AccessibilityInfo } from 'react-native';

import { afterMount } from './afterMount.ts';
import { bringIntoView, type SightScroll } from './intoView.ts';
import {
  moveScreenReaderFocus,
  takeScreenReaderFocus,
  type ScreenReaderTarget,
} from './screenReaderFocus.ts';
import { screenReaderNow } from './screenReaderNow.ts';

export function focusBeforeNoticeCloses(
  scroll: SightScroll,
  target: ScreenReaderTarget,
  close: (focused: boolean) => void,
): () => void {
  let cancelled = false;
  let stopFrame = () => {};

  const finish = (focused: boolean) => {
    if (cancelled) return;
    close(focused);
    if (focused) {
      stopFrame = afterMount(() => {
        if (target.isConnected) bringIntoView(scroll, target, false);
      });
    }
  };

  void Promise.resolve(screenReaderNow() ?? AccessibilityInfo.isScreenReaderEnabled()).then(
    (on) => {
      if (cancelled) return;
      if (!on || !target.isConnected) {
        finish(false);
        return;
      }

      bringIntoView(scroll, target, false, {}, () => {
        if (cancelled) return;
        // Removing the notice before Android takes accessibility focus sends TalkBack to the switcher.
        void takeScreenReaderFocus(target).then((focused) => {
          if (cancelled) return;
          if (focused === null) {
            moveScreenReaderFocus(target);
            stopFrame = afterMount(() => finish(target.isConnected));
            return;
          }
          finish(focused);
        });
      });
    },
    () => finish(false),
  );

  return () => {
    cancelled = true;
    stopFrame();
  };
}
