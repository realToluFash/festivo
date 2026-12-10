import { tokens } from '../theme/tokens.ts';

export const NOTE_LINE = 24;
export const NOTE_SHORTEST = NOTE_LINE * 4 + tokens.spaceSm * 2;
export const NOTE_TALLEST = NOTE_LINE * 10 + tokens.spaceSm * 2;

/** Half the sheet the keys leave, so what sits under the box scrolls up above them; never under four lines nor over ten. */
export function noteBoxTallest(room: number | null): number | null {
  if (room == null) return null;
  return Math.max(NOTE_SHORTEST, Math.min(NOTE_TALLEST, room / 2));
}
