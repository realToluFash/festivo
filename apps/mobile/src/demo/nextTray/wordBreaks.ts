/** The narrowest a name column gets beside its control, so a short name never squeezes into a sliver (sc-125245). */
export const NAME_MIN = 128;

/** Every place a name may wrap, one per line: at a space, and after a hyphen that is part of the name. */
export function wordsOf(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, '\n')
    .replace(/-(?=\S)/g, '-\n');
}
