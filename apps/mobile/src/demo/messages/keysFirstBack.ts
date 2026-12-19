/** A drag that closes the sheet ends a touch on its content no longer ago than this; a Back never does. */
export const DRAG_TOUCH_MS = 100;

/** Who is this?'s sheet hears Back and a closing drag alike; the scrim is keys-first in the Sheet itself, as in the product. A build with EscapeAsBack hides the keys on Back natively, so there only a drag reaches this and it always closes, keys and all (sc-195433). Expo Go has no EscapeAsBack, so there Back with the keys up on Android drops only the keys (sc-194920). */
export function backDropsKeys({
  android,
  nativeBack,
  keysUp,
  sinceTouchEnded,
}: {
  android: boolean;
  nativeBack: boolean;
  keysUp: boolean;
  sinceTouchEnded: number;
}): boolean {
  return android && !nativeBack && keysUp && sinceTouchEnded >= DRAG_TOUCH_MS;
}
