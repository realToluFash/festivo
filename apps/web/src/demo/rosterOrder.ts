const DAY = 24 * 60;
const DAY_TURNS = 6 * 60;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Minutes from 06:00, so a start after midnight sorts last; a start that names its day ("Fri 6 Nov, 16:00") sorts by it. The product sorts on sc-3908's full start. */
function minutesOf(clock: string): number {
  const dated = /^\S+ (\d{1,2}) (\S+), (\d{2}):(\d{2})$/.exec(clock);
  if (dated != null)
    return (
      Date.UTC(2026, MONTHS.indexOf(dated[2] as string), Number(dated[1])) / 60_000 +
      Number(dated[3]) * 60 +
      Number(dated[4])
    );
  const [hours, minutes] = clock.split(':').map(Number);

  return ((hours as number) * 60 + (minutes as number) - DAY_TURNS + DAY) % DAY;
}

/** By shift start, then name; people with no shift after everyone with one (sc-3906). */
export function inRosterOrder<T extends { name: string }>(
  people: readonly T[],
  startOf: (one: T) => string | null,
): T[] {
  return [...people].sort((a, b) => {
    const left = startOf(a);
    const right = startOf(b);
    if (left == null || right == null) {
      if (left !== right) return left == null ? 1 : -1;
    } else if (minutesOf(left) !== minutesOf(right)) return minutesOf(left) - minutesOf(right);

    return a.name.localeCompare(b.name, 'en');
  });
}
