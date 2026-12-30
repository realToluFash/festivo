import { type PlaceKept, placeKept } from './placeKept.ts';

interface Laid {
  y: number;
  width: number;
  height: number;
}
interface Row extends Laid {
  card: string;
}
interface Held {
  id: string;
  /** How far past the row's top the view's top stood, negative in the gap above it. */
  into: number;
  height: number;
}

export interface RowKept extends PlaceKept {
  cardLaid: (card: string, laid: Laid) => void;
  cardGone: (card: string) => void;
  rowLaid: (id: string, row: Row) => void;
  rowGone: (id: string) => void;
}

/** A page of cards of rows that goes back, when the iPad is turned, to the row at the top of the view, however tall what stands above it has become. From its end it goes back to its end, and above the first row to the same offset. */
export function rowKept(): RowKept {
  const cards = new Map<string, Laid>();
  const rows = new Map<string, Row>();
  let at = 0;
  let ended = false;
  /** Undefined until a turn starts, and kept through every turn after it until the page is scrolled. */
  let held: Held | null | undefined;

  const topOf = (row: Row) => (cards.get(row.card)?.y ?? 0) + row.y;
  const atTop = (): Held | null => {
    const down = [...rows]
      .map(([id, row]) => ({ id, top: topOf(row), height: row.height }))
      .sort((one, other) => one.top - other.top);
    if (down[0] == null || at < down[0].top) return null;
    const row = down.find((one) => one.top + one.height > at);

    return row == null ? null : { id: row.id, into: at - row.top, height: row.height };
  };
  /** The first thing laid out at another width is the turn starting, with every other still where it was read. */
  const turning = (was: Laid | undefined, now: Laid) => {
    if (held === undefined && was != null && was.width !== now.width) held = atTop();
  };
  const place = placeKept({
    read: (y, atEnd) => {
      at = y;
      ended = atEnd;
      held = undefined;
    },
    put: (y, end) => {
      const row = held == null ? undefined : rows.get(held.id);
      if (held == null || row == null) return y;
      if (ended) return end;

      return topOf(row) + (held.into > 0 ? (held.into * row.height) / held.height : held.into);
    },
  });

  return {
    ...place,
    cardLaid: (card, laid) => {
      turning(cards.get(card), laid);
      cards.set(card, laid);
    },
    cardGone: (card) => {
      cards.delete(card);
    },
    rowLaid: (id, row) => {
      turning(rows.get(id), row);
      rows.set(id, row);
    },
    rowGone: (id) => {
      rows.delete(id);
    },
  };
}
