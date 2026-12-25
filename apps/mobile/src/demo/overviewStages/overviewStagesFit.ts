import { atAccessibilitySizes, titleSize } from '../../layout/textSize.ts';

/** What a drag, leaving the page or loading it again leaves of the room kept: nothing, so the room is what is asked then. */
export const NO_ROOM_KEPT = 0;

/** The room under the last card while the page rests: it grows at once with what a message asks and is never taken back, so nothing moves under a finger when a message leaves. */
export function roomKept(kept: number, asked: number): number {
  return Math.max(kept, asked);
}

/** The cover's name is the page's title. From the accessibility sizes on it is 24 on every layout, which the app's table of titles has no step for, so it is drawn as the app's title of 26, its size on an iPad on its side. */
export const NAME_AS_TITLE = 26;

/** From the accessibility sizes on no text on the page draws larger than its name: the size the name drew at or, until it says, the app's step for it. Below those sizes there is no cap. */
export function capUnderName(fontScale: number, drawn?: number): number | null {
  if (!atAccessibilitySizes(fontScale)) return null;

  return drawn ?? titleSize(NAME_AS_TITLE, fontScale);
}
