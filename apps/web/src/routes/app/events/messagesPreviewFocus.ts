import { useLayoutEffect } from 'react';

/** The preview sits above the send check, so when it changes height the check's focused control is brought back into view. */
export function useCheckFocusKeptInView(guestId: string | null, waits: boolean): void {
  useLayoutEffect(() => {
    const focused = document.activeElement;

    if (focused?.closest('.mg-check') != null) focused.scrollIntoView?.({ block: 'nearest' });
  }, [guestId, waits]);
}
