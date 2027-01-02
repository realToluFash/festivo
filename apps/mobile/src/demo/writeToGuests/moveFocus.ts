import { Platform } from 'react-native';

import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';

interface InBrowser {
  tabIndex: number;
  hasAttribute: (name: string) => boolean;
  setAttribute: (name: string, value: string) => void;
  focus: (how: { preventScroll: boolean }) => void;
}

/** The screen reader's focus, and a browser's too: there, what had it has gone and the page would take it. */
export function moveFocus(view: ScreenReaderTarget | null): void {
  moveScreenReaderFocus(view);
  if (Platform.OS !== 'web' || view == null) return;
  const element = view as unknown as InBrowser;
  if (element.tabIndex < 0 && !element.hasAttribute('tabindex'))
    element.setAttribute('tabindex', '-1');
  element.focus({ preventScroll: true });
}
