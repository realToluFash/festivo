import { tokens } from '../theme/tokens.ts';

/** The least width a bar's words keep beside its actions, which go under them once less is left. */
export const BAR_WORDS_WRAP_WIDTH = 160;

/** The width a bar's mark takes, so its words start in the same place whichever bar is up. */
export const BAR_MARK = 18;

/** A word’s drawn width with a point over for rounding. */
function whole(widestWord: number): number {
  return Math.ceil(widestWord) + 1;
}

/** Whether Arrange and Seat share one row: each half of the track holds the wider of the two words. True until measured (sc-205642). */
export function halvesHold(track: number, widestWord: number): boolean {
  if (track === 0 || widestWord === 0) return true;
  const half = (track - 2 * tokens.spaceXxs - tokens.spaceHair) / 2;

  return whole(widestWord) <= half - 2 * tokens.spaceMd;
}

/** What OnOffSwitch draws around its word: its padding and edge on both sides, its dot and the gap after it. */
export const SWITCH_AROUND = 2 * tokens.spaceLg + 2 + 10 + tokens.spaceXs;

/** Whether Snap to grid's On or Off sits beside its label, reckoned from the wider of the two so a tap never moves it: the label keeps room for its widest word. True until measured (sc-205642). */
export function stateBeside(row: number, widestWord: number, widerState: number): boolean {
  if (row === 0 || widestWord === 0 || widerState === 0) return true;

  return whole(widestWord) + tokens.spaceMd + SWITCH_AROUND + whole(widerState) <= row;
}
