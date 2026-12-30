/** In points from the top of what the list scrolls. */
export interface Answer {
  /** The switch over the rows. */
  head: number;
  top: number;
  ends: number;
  /** Of its row, blank over its words and under them. */
  blank: number;
  /** Where each line over somebody found begins, in order: a list at rest cuts none of them. Null for nobody. */
  starts: readonly number[] | null;
}

export interface Rest {
  offset: number;
  /** The switch stays over the rows as they scroll under it. */
  holds: boolean;
  /** What the list needs under its rows to come to rest there. */
  foot: number;
}

const CLEAR = 8;

/** Where a list `tall` high rests so that a search's whole answer stands over the `keys`: at its top if that shows it. For somebody found, from the first line that leaves them room, their heading if it can stay. For nobody, past the headings that count nobody if the switch can stay, and past the switch too if not. */
export function restOver(
  tall: number,
  keys: number,
  { head, top, ends, blank, starts }: Answer,
): Rest {
  const room = tall - keys;
  const under = ends - blank + CLEAR;
  const at = (offset: number, holds: boolean): Rest => ({
    offset,
    holds,
    foot: Math.max(0, offset + tall - ends),
  });
  if (under <= room) return at(0, false);
  if (starts != null) {
    const whole = Math.min(Math.max(top, under - room), top + blank);

    return at(starts.find((start) => start >= under - room) ?? whole, false);
  }
  const over = head + under - top - room;
  if (over <= blank) return at(top - head + Math.max(0, over), true);

  return at(Math.max(top, under - room), false);
}
