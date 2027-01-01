export interface Spot {
  top: number;
  tall: number;
}

/** A list as it stands: where each thing in it is from its content's top, and how far it is scrolled. */
export interface Stand {
  offset: number;
  tall: number;
  spots: ReadonlyMap<string, Spot>;
  /** How far down its row a card shorter than its neighbour sits. */
  drops: Readonly<Record<string, number>>;
}

interface Keeps {
  /** The tray being dished, which nothing moves while any of it is in view. */
  first: string | null;
  worked: string | null;
  rows: readonly (readonly string[])[];
}

const clamp = (value: number, most: number) => Math.min(Math.max(0, value), Math.max(0, most));

const dropOf = ({ drops }: Pick<Stand, 'drops'>, key: string) => drops[key] ?? 0;

const topIn = (stand: Stand, key: string) => (stand.spots.get(key)?.top ?? 0) + dropOf(stand, key);

function inView(stand: Stand, key: string): boolean {
  const spot = stand.spots.get(key);
  if (spot == null || spot.tall === 0) return false;
  const top = topIn(stand, key) - stand.offset;

  return top + spot.tall > 0 && top < stand.tall;
}

/** What keeps its place on the screen: the tray being dished, then the dish worked on, then the highest thing in view that is still there. */
export function anchorOf(
  was: Stand,
  there: ReadonlyMap<string, Spot>,
  { first, worked }: Pick<Keeps, 'first' | 'worked'>,
): string | null {
  for (const key of [first, worked])
    if (key != null && there.has(key) && inView(was, key)) return key;
  const seen = [...was.spots.keys()]
    .filter((key) => there.has(key) && inView(was, key))
    .sort((a, b) => topIn(was, a) - topIn(was, b));

  return seen.find((key) => topIn(was, key) >= was.offset) ?? seen[0] ?? null;
}

export interface Held {
  offset: number;
  drops: Record<string, number>;
  moved: string[];
}

/** Where the list has to stand, after what is in it has changed, for what is being worked on to stay where it was. */
export function held(
  was: Stand,
  { spots, content }: { spots: ReadonlyMap<string, Spot>; content: number },
  keeps: Keeps,
): Held {
  const anchor = anchorOf(was, spots, keeps);
  const room = (key: string) => {
    const row = keeps.rows.find((one) => one.includes(key)) ?? [];
    const tall = (one: string) => spots.get(one)?.tall ?? 0;

    return Math.max(tall(key), ...row.map(tall)) - tall(key);
  };
  const before = (key: string) => topIn(was, key) - was.offset;
  const top = (key: string) => spots.get(key)?.top ?? 0;
  const offset =
    anchor == null
      ? was.offset
      : top(anchor) + clamp(dropOf(was, anchor), room(anchor)) - before(anchor);
  const stands = clamp(offset, content - was.tall);
  const drops: Record<string, number> = {};
  for (const key of keeps.rows.flat()) {
    const most = room(key);
    const wants =
      key === anchor || !was.spots.has(key) ? dropOf(was, key) : before(key) + stands - top(key);
    const drop = clamp(wants, most);
    if (drop > 0) drops[key] = drop;
  }
  const moved = [...spots.keys()].filter(
    (key) =>
      was.spots.has(key) && Math.abs(top(key) + (drops[key] ?? 0) - stands - before(key)) > 0.5,
  );

  return { offset: stands, drops, moved };
}

interface Row extends Spot {
  key: string;
}

/** Where a row is in its card, or, for one of a row's own buttons, in that row. */
export interface Laid extends Spot {
  within: string | null;
}

/** Everything in a card that is pressed as one, in order. A row whose buttons stand one over the other is each of them. */
export function buttonsOf(rows: Readonly<Record<string, Laid>>): Row[] {
  const split = new Set(Object.values(rows).map(({ within }) => within));

  return Object.entries(rows)
    .filter(([key]) => !split.has(key))
    .map(([key, { top, tall, within }]) => ({
      key,
      top: top + (within == null ? 0 : (rows[within]?.top ?? 0)),
      tall,
    }))
    .sort((a, b) => a.top - b.top);
}

/** How a card's name row stands while the card is scrolled `past` the list's edge. It never lies on part of a button: it gives up its count first, and then goes up with its card. */
export function nameRow(
  {
    full,
    small,
    rows,
  }: {
    /** How tall it is with the count, and without. */
    full: number;
    small: number;
    /** The card's rows of buttons, from the card's top, in order. */
    rows: readonly Row[];
  },
  past: number,
): { most: number; counts: boolean; covered: string[] } {
  const last = rows.at(-1);
  if (last == null) return { most: 0, counts: true, covered: [] };
  const most = Math.max(0, last.top - small);
  const counts = past <= 0 || past + full <= last.top;
  const edge = clamp(past, most) + (counts ? full : small);

  return {
    most,
    counts,
    covered:
      past <= 0 ? [] : rows.filter((row) => row !== last && row.top < edge).map(({ key }) => key),
  };
}
