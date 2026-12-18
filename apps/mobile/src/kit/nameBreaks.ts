const BREAK = '\u200B';

/** A name free to break after each hyphen between two parts, which Android otherwise holds together and cuts mid-word once the pair is wider than its line (sc-60684). Its accessibility label stays as written. */
export function breakableName(name: string): string {
  return name.replace(/(?<=\p{L})-(?=\p{L})/gu, `-${BREAK}`);
}
