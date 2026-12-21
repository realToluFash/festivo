const COUNT_AFTER_DOT = / · (?=\d[^·]*$)/u;

/** sc-199213: a follow-up chip's last dot and its count joined by no-break spaces, so a wrap never splits them, as the app's chip does since #7970. */
export function countKept(chip: string): string {
  return chip.replace(COUNT_AFTER_DOT, '\u00a0·\u00a0');
}
