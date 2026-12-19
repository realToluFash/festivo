/** A drag that closes the sheet ends a touch on its content no longer ago than this; a scrim tap or Back never does. */
export const DRAG_TOUCH_MS = 100;

/** Who is this?'s sheet hears Back, a scrim tap and a closing drag alike; with the keys up on Android, all but the drag drop only the keys (sc-194920). A build with EscapeAsBack hides the keys on Back natively, so there only the scrim tap reaches this: the product takes keys-first Back from EscapeAsBack, not from this rule. */
export function backDropsKeys({
  android,
  keysUp,
  sinceTouchEnded,
}: {
  android: boolean;
  keysUp: boolean;
  sinceTouchEnded: number;
}): boolean {
  return android && keysUp && sinceTouchEnded >= DRAG_TOUCH_MS;
}
