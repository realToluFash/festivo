import { piecesIn, wordsIn } from './textSize.ts';

/** The narrowest a name column gets beside its control, so a short name never squeezes into a sliver (sc-125245). */
export const NAME_MIN = 128;

/** A name column's least width: its widest word, never under NAME_MIN, never over its row; before the row is laid out, NAME_MIN (sc-125245). */
export function nameColumnMin(row: number, words: readonly number[]): number {
  if (row <= 0) return NAME_MIN;
  return Math.min(Math.max(NAME_MIN, ...words), row);
}

/** The words a name column must keep whole: each piece after a hyphen on iOS, but the whole hyphenated word on Android, whose line breaker with hyphenation off never breaks at a hyphen (sc-125245). */
export function namePieces(text: string, os: string): string[] {
  return os === 'android' ? wordsIn([text]) : piecesIn([text]);
}
