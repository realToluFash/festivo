/** What New message's conversation remembers of the check held on a phone: whether the host dragged it, and whether a press on it has failed, so a retry waiting after a failure stays where the failure left it (sc-137714, qa6's #144123 on sc-134695). */
export type Hold = { dragged: boolean; failed: boolean };

export const HOLD_STARTS: Hold = { dragged: false, failed: false };

export type HoldEvent =
  | { kind: 'drag'; kept: boolean }
  | { kind: 'holdChanged' }
  | { kind: 'settleAfresh' }
  | { kind: 'pressFailed' }
  | { kind: 'pressAgain' };

/** Only a drag made while the check is held, or while the whole page scrolls, is kept, and a check opening drops it, so a drag while writing never keeps a check from opening at its top. A press failing drops the drag, as its line shows at the check's end; pressing again keeps both. */
export function holdAfter(hold: Hold, event: HoldEvent): Hold {
  switch (event.kind) {
    case 'drag':
      return { ...hold, dragged: event.kept };
    case 'settleAfresh':
      return { ...hold, dragged: false };
    case 'holdChanged':
      return HOLD_STARTS;
    case 'pressFailed':
      return { dragged: false, failed: true };
    case 'pressAgain':
      return hold;
  }
}

/** Where a settle takes New message's conversation: its end, the top of the check held there, or nowhere, as the check stays where the host dragged it (sc-126757, sc-137714). A held check whose press failed settles at its end, so the line under its buttons shows over the composer and the keys, and stays there while a retry waits. On a phone on its side with the keys up the whole page scrolls: a drag up to To stays there while writing too, and `footTop` is the composer's head, its refusal line first (sc-31556). */
export type SettleTo = 'end' | 'checkTop' | 'footTop' | 'stays';

export function settleTo({
  heldAtTop,
  hold,
  measured,
  sideways,
}: {
  heldAtTop: boolean;
  hold: Hold;
  measured: boolean;
  /** The whole page scrolls; `footFirst` while the composer's head is what to show, its refusal or the Subject being typed. */
  sideways?: { footFirst: boolean } | undefined;
}): SettleTo {
  if ((heldAtTop || sideways != null) && hold.dragged) return 'stays';
  if (!heldAtTop && sideways?.footFirst === true) return 'footTop';
  if (hold.failed) return 'end';

  return heldAtTop && measured ? 'checkTop' : 'end';
}
