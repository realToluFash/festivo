import type { RefObject } from 'react';

import { useBandPlace } from '../BandPlace.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { useFirstTall } from '../useFirstTall.ts';

/** Keeps the offline band over the page while its first row is seen whole over the fade. */
export function useFirstUnderBand(first: string, offsetRef: RefObject<number>) {
  const { tall, scrolled, onRow } = useFirstTall(first, offsetRef);

  return { band: useBandPlace(tall == null ? null : tall + FOOT_FADE), scrolled, onRow };
}
