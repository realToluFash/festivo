import { tokens } from '../theme/tokens.ts';

export const NOTE_LINE = 24;
export const NOTE_SHORTEST = NOTE_LINE * 4 + tokens.spaceSm * 2;
export const NOTE_TALLEST = NOTE_LINE * 10 + tokens.spaceSm * 2;

/** Half the sheet the keys leave, so what sits under the box scrolls up above them; never under four lines nor over ten. */
export function noteBoxTallest(room: number | null): number | null {
  if (room == null) return null;
  return Math.max(NOTE_SHORTEST, Math.min(NOTE_TALLEST, room / 2));
}

/** What a phone sheet can show above the keys: from the safe area's top to the keys' top, or null while they are down. */
export function sheetRoomAboveKeys(keysTop: number | null, safeTop: number): number | null {
  return keysTop == null ? null : keysTop - safeTop;
}

/** The rules box's tallest on a phone on its side with the keys up: the room above the keys less the grabber's strip, the panel's padding and the box's top in its Field, measured so a larger text size's label still leaves Save changes above the keys (sc-138190). */
export function sidewaysRulesBox(room: number, strip: number, pad: number, boxTop: number): number {
  return Math.max(0, room - strip - pad * 2 - boxTop);
}

/** Where a phone sheet scrolls to as the keys come up: the box's foot, count and buttons above the keys, or, where they cannot all fit, the box's last line still in view with the rest a scroll below (sc-138190). Measured from the sheet's content top. */
export function keysUpScroll({
  frame,
  boxFoot,
  actionsFoot,
}: {
  frame: number;
  boxFoot: number;
  actionsFoot: number;
}): number {
  return Math.max(0, Math.min(actionsFoot - frame, boxFoot - NOTE_LINE - tokens.spaceSm));
}
