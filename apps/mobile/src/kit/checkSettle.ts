/** What New message's conversation remembers of the check held on a phone: whether the host dragged it, and whether a press on it has failed, so a retry waiting after a failure stays where the failure left it (sc-137714, qa6's #144123 on sc-134695). */
export type Hold = { dragged: boolean; failed: boolean };

export const HOLD_STARTS: Hold = { dragged: false, failed: false };

export type HoldEvent =
  | { kind: 'drag'; heldAtTop: boolean }
  | { kind: 'holdChanged' }
  | { kind: 'pressFailed' }
  | { kind: 'pressAgain' };

/** Only a drag made while the check is held counts, so a drag while writing never keeps a check from opening at its top. A press failing drops the drag, as its line shows at the check's end; pressing again keeps both. */
export function holdAfter(hold: Hold, event: HoldEvent): Hold {
  switch (event.kind) {
    case 'drag':
      return { ...hold, dragged: event.heldAtTop };
    case 'holdChanged':
      return HOLD_STARTS;
    case 'pressFailed':
      return { dragged: false, failed: true };
    case 'pressAgain':
      return hold;
  }
}

/** Where a settle takes New message's conversation: its end, the top of the check held there, or nowhere, as the check stays where the host dragged it (sc-126757, sc-137714). A held check whose press failed settles at its end, so the line under its buttons shows over the composer and the keys, and stays there while a retry waits. */
export type SettleTo = 'end' | 'checkTop' | 'stays';

export function settleTo({
  heldAtTop,
  hold,
  measured,
}: {
  heldAtTop: boolean;
  hold: Hold;
  measured: boolean;
}): SettleTo {
  if (heldAtTop && hold.dragged) return 'stays';
  if (hold.failed) return 'end';

  return heldAtTop && measured ? 'checkTop' : 'end';
}
