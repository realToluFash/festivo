/** In points from the top of what the list scrolls. */
export interface Answer {
  /** The switch over the rows. */
  head: number;
  top: number;
  ends: number;
  /** Of nobody's row, blank over its line and under its button. Null for somebody found, whose heading counts them and stays. */
  blank: number | null;
}

export interface Rest {
  offset: number;
  /** The switch stays over the rows as they scroll under it. */
  holds: boolean;
  /** What the list needs under its rows to come to rest there. */
  foot: number;
}

const CLEAR = 8;

/** Where a list `tall` high rests so that a search's whole answer stands over the `keys`: at its top if that shows it. For nobody, past the headings that count nobody if the switch can stay, and past the switch too if not. */
export function restOver(tall: number, keys: number, { head, top, ends, blank }: Answer): Rest {
  const room = tall - keys;
  const under = ends - (blank ?? 0) + CLEAR;
  const at = (offset: number, holds: boolean): Rest => ({
    offset,
    holds,
    foot: Math.max(0, offset + tall - ends),
  });
  if (under <= room) return at(0, false);
  if (blank == null) return at(Math.min(head, under - room), false);
  const over = head + under - top - room;
  if (over <= blank) return at(top - head + Math.max(0, over), true);

  return at(Math.max(top, under - room), false);
}
