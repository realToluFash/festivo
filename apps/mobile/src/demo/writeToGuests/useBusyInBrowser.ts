import { type RefObject, useLayoutEffect } from 'react';
import { Platform, type ViewInstance } from 'react-native';

interface InBrowser {
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
}

/** A browser takes the focus off a button that is disabled: there, a busy one is only said to be. */
export function useBusyInBrowser(view: RefObject<ViewInstance | null>, busy: boolean): void {
  useLayoutEffect(() => {
    const button = view.current as unknown as InBrowser | null;
    if (Platform.OS !== 'web' || !busy || button == null) return undefined;
    button.setAttribute('aria-disabled', 'true');

    return () => button.removeAttribute('aria-disabled');
  }, [view, busy]);
}
