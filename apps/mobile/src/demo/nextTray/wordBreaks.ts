/** The narrowest a name column gets beside its control, so a short name never squeezes into a sliver (sc-125245). */
export const NAME_MIN = 128;

/** Every place a name may wrap, one per line: at a space, and after a hyphen on iOS only, since Android's line breaker with hyphenation off never breaks at a hyphen (sc-125245). */
export function wordsOf(name: string, os: string): string {
  const words = name.trim().replace(/\s+/g, '\n');
  return os === 'android' ? words : words.replace(/-(?=\S)/g, '-\n');
}
