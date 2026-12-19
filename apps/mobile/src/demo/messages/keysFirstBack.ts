/** A drag that closes the sheet ends a touch on its content no longer ago than this; Back never does. */
export const DRAG_TOUCH_MS = 100;

/** Who is this?'s sheet hears Back and a closing drag alike: on Android, Back with the keys up drops only the keys (sc-194920). */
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
