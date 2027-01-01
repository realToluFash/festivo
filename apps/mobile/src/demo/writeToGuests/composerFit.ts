/** Up to this much, larger words stay on one line of the box; past it the box is mostly one field. */
export const FIELD_MOST = 2;
export const LINES_IN_SIGHT = 2;
/** On more rows than this the band is a page’s own, not a line over it. */
const BAND_ROWS = 2;

const RULES = 2;

/** What the box keeps over the keyboard before anything else: its bar, two whole lines of the message and its tools. */
export function keptOverKeys({
  bar,
  tools,
  line,
  keys,
}: {
  bar: number | null;
  tools: number | null;
  line: number;
  keys: number;
}): number | null {
  return bar == null || tools == null ? null : bar + tools + RULES + LINES_IN_SIGHT * line + keys;
}

/** How tall the band is over the page at its smaller size, or more than there ever is. */
export const smallBand = (tall: number, rows: number): number =>
  rows > BAND_ROWS ? Infinity : tall;
