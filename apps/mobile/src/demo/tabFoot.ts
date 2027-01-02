import { tokens } from '../theme/tokens.ts';
import { FOOT_FADE } from './guestList/footFade.ts';

/** How far the uplift's phone tab bar floats above the screen's foot (sc-190505). */
export function tabFoot(bottomInset: number): number {
  return Math.max(bottomInset - tokens.spacePillEnd, tokens.spaceLg);
}

/** The room a page keeps under its last row, so at its end that row stands whole over the fade. */
export function overFade(room: number): number {
  return Math.max(room, FOOT_FADE + tokens.spaceSm);
}
