import { tokens } from '../theme/tokens.ts';

/** Whether Terms · Privacy no longer fits on one line in `room`, as French does at the largest text sizes, and so sits as one link above the other with no dot (sc-74249, sc-167966). */
export function legalStacks(widths: { terms: number; dot: number; privacy: number }, room: number) {
  return room > 0 && widths.terms + widths.dot + widths.privacy > room;
}

/** The width a link's word has on a line of `line`, less the link's padding at each end: a word wider than it steps down rather than break (sc-74249). */
export function legalWordRoom(line: number) {
  return Math.max(0, line - 2 * tokens.spaceLg);
}
