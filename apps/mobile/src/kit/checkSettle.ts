/** Where a settle takes New message's conversation: its end, the top of the check held there, or nowhere, as the check stays where the host dragged it (sc-126757, sc-137714). A held check whose press failed settles at its end, so the line under its buttons shows over the composer and the keys (qa6's #144123 on sc-134695). */
export type SettleTo = 'end' | 'checkTop' | 'stays';

export function settleTo({
  heldAtTop,
  dragged,
  measured,
  failed = false,
}: {
  heldAtTop: boolean;
  dragged: boolean;
  measured: boolean;
  failed?: boolean;
}): SettleTo {
  if (heldAtTop && dragged) return 'stays';
  if (failed) return 'end';

  return heldAtTop && measured ? 'checkTop' : 'end';
}

export type HoldEvent = { kind: 'drag'; heldAtTop: boolean } | { kind: 'holdChanged' };

/** Whether the conversation counts as dragged after `event`: only a drag made while the check is held does, and a hold starting or ending, or a press failing, starts afresh, so a drag while writing never keeps a check from opening at its top. */
export function draggedAfter(event: HoldEvent): boolean {
  return event.kind === 'drag' && event.heldAtTop;
}
