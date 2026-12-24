import { tokens } from '../../theme/tokens.ts';

export const SELECT_CHEVRON = 16;
/** What a select box draws around its value: its edges, its padding, and the chevron with its gap. */
const SELECT_AROUND = 2 + 2 * tokens.spaceLg + tokens.spaceSm + SELECT_CHEVRON;

/** Whether two select boxes side by side in `row` each hold a word `word` wide; true until both are measured (sc-207371). */
export function selectsHold(row: number, word: number): boolean {
  if (row === 0 || word === 0) return true;

  return Math.ceil(word) + 1 <= (row - tokens.spaceMd) / 2 - SELECT_AROUND;
}

export const SEAT_LABEL = 64;
/** Past this share of the row, "Seat 10" on one line leaves too little for the guest's name beside it. */
const SEAT_LABEL_MOST = 0.25;

/** A chair label's width, one for every chair of the table: the longest label on one line, or its widest word where that takes too much of the row, so the number goes under the word (sc-207371). Null until measured. */
export function seatLabelWidth(widths: {
  room: number;
  label: number;
  word: number;
}): number | null {
  const { room, label, word } = widths;
  if (room === 0 || label === 0 || word === 0) return null;
  const drawn = label <= room * SEAT_LABEL_MOST ? label : word;

  return Math.max(SEAT_LABEL, Math.ceil(drawn) + 1);
}
