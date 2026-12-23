const BREAK = '\u200B';

/** A name free to break after each hyphen between two parts, which Android otherwise holds together and cuts mid-word once the pair is wider than its line (sc-60684). Its accessibility label stays as written. */
export function breakableName(name: string): string {
  return name.replace(/(?<=\p{L})-(?=\p{L})/gu, `-${BREAK}`);
}

/** How many lines a name takes, one per word and a hyphenated pair counting as two, so each word has a line of its own and a word too long for its line shrinks rather than breaking between letters (sc-184323). */
export function linesFor(name: string): number {
  return name.split(/[\s-]+/).filter(Boolean).length;
}
