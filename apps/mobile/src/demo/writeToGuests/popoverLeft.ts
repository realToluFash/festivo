/** A popover starts at its opener's own left edge, or as far left of it as keeps the whole of it on the screen. */
export function popoverLeft(opener: number, across: number, ends: number): number {
  return Math.min(opener, ends - across);
}
