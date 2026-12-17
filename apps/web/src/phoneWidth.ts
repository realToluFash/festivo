import { useSyncExternalStore } from 'react';

/** The width `styles.css` lays out as a phone at and under. */
export const PHONE_WIDTH = '(width <= 40rem)';

/** The width `styles.css` sets two columns side by side from: 1280 × 800 and up. */
export const WIDE_WIDTH = '(width >= 64rem)';

/** The width roster.css docks a panel beside its list from: 1280 px and up (sc-71607). */
export const DESK_WIDTH = '(width >= 80rem)';

/** 641 to 1023 px (sc-131250): the event's sidebar and one pane beside it, the list or what is open in its place. */
export const ONE_PANE = `(not ${PHONE_WIDTH}) and (not ${WIDE_WIDTH})`;

export function usePhoneWidth(): boolean {
  return useMatches(PHONE_WIDTH);
}

export function useWideWidth(): boolean {
  return useMatches(WIDE_WIDTH);
}

export function useMatches(media: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(media);
      query.addEventListener('change', changed);

      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(media).matches,
  );
}
