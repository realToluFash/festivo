import { type SetStateAction, useEffect, useState } from 'react';

import type { Anchor } from '../components/Summary.tsx';

export const SETTLE_EVERY_MS = 150;
export const SETTLE_TRIES = 12;
export const FOLLOW_TRIES = 100;
export const SHEET_AFTER_MS = 800;

export function hasSettled(before: Anchor | null, now: Anchor): boolean {
  return (
    now.width > 0 &&
    before != null &&
    before.x === now.x &&
    before.y === now.y &&
    before.width === now.width
  );
}

function samePlace(a: Anchor, b: Anchor): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.top === b.top;
}

/** One measure after a fixed wait can land before Android lays the button out, and the button can still move after it opens. */
export function openOnceSettled(
  measure: (then: (now: Anchor | null) => void) => void,
  place: (next: SetStateAction<Anchor | null>) => void,
  afterMs: number,
): () => void {
  let gone = false;
  let tries = 0;
  let before: Anchor | null = null;
  let opened: Anchor | null = null;
  const heard = (now: Anchor | null) => {
    if (gone) return;
    const was = before;
    before = now;
    if (now == null || now.width <= 0) return;
    if (opened == null) {
      if (hasSettled(was, now) || tries >= SETTLE_TRIES) {
        opened = now;
        place(now);
      }
      return;
    }
    if (hasSettled(was, now) && !samePlace(opened, now)) {
      const to = now;
      opened = to;
      place((shown) => (shown == null ? null : to));
    }
  };
  // The next look is set before this one is answered, so a measure that never answers cannot stall it.
  const look = () => {
    tries += 1;
    if (tries < FOLLOW_TRIES) wait = setTimeout(look, SETTLE_EVERY_MS);
    measure(heard);
  };
  let wait = setTimeout(look, afterMs);

  return () => {
    gone = true;
    clearTimeout(wait);
  };
}

export function sheetSettledAtFirst(phone: boolean): boolean {
  return !phone;
}

export function settleSheetLater(settled: boolean, settle: () => void): (() => void) | undefined {
  if (settled) return undefined;
  const later = setTimeout(settle, SHEET_AFTER_MS);

  return () => clearTimeout(later);
}

/** A phone sheet a state opens by itself waits for the screen to settle: on Android one put up as the screen mounts can show nothing, or only its scrim. */
export function useSheetSettles(phone: boolean): boolean {
  const [settled, setSettled] = useState(sheetSettledAtFirst(phone));

  useEffect(() => settleSheetLater(settled, () => setSettled(true)), [settled]);

  return settled;
}
