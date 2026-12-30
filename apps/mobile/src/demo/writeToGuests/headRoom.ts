/** A closed row as it wraps at the accessibility sizes: a name and a line, two lines each, and its room. */
const ROW_WORDS = 2 * 17 * 1.3 + 2 * 15 * 1.35;
const ROW_ROOM = 24;

/** What is held over a list leaves a whole closed row of it over the foot, or is not held (sc-190512, #217033). */
export function headStays({
  frame,
  head,
  foot,
  scale,
}: {
  frame: number | null;
  head: number | null;
  foot: number;
  scale: number;
}): boolean {
  if (frame == null || head == null) return true;

  return frame - head - foot >= ROW_WORDS * scale + ROW_ROOM;
}
