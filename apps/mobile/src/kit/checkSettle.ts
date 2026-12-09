/** Where a settle takes New message's conversation: its end, the top of the check held there, or nowhere, as the check stays where the host dragged it (sc-126757, sc-137714). */
export type SettleTo = 'end' | 'checkTop' | 'stays';

export function settleTo({
  heldAtTop,
  dragged,
  measured,
}: {
  heldAtTop: boolean;
  dragged: boolean;
  measured: boolean;
}): SettleTo {
  if (heldAtTop && dragged) return 'stays';

  return heldAtTop && measured ? 'checkTop' : 'end';
}

export type HoldEvent = { kind: 'drag'; heldAtTop: boolean } | { kind: 'holdChanged' };

/** Whether the conversation counts as dragged after `event`: only a drag made while the check is held does, and a hold starting or ending starts afresh, so a drag while writing never keeps a check from opening at its top. */
export function draggedAfter(event: HoldEvent): boolean {
  return event.kind === 'drag' && event.heldAtTop;
}
