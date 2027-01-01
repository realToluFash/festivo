/** A letter's share of the text size, on the wide side, so that a word is never given too little. */
const LETTER = 0.54;

/** Room for the longest word of a line at this size: with less, iOS breaks it between two letters. */
export function longestWordAt(size: number, words: string): number {
  const longest = Math.max(...words.split(/\s+/u).map((word) => word.length));

  return Math.ceil(longest * size * LETTER);
}
