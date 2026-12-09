export interface ServingPlace {
  kind?: string;
  name: string | null;
  seats: readonly string[];
}

export type ServingPlaceWords =
  | { kind: 'name'; name: string }
  | { kind: 'row'; label: string }
  | { kind: 'seat'; seat: string }
  | { kind: 'numbered'; first: string; last: string }
  | { kind: 'span'; first: string; last: string };

const NUMBERED = /^(?:(.*\S)\s+)?(\d+)$/u;

/**
 * How a place a tray serves is named (sc-4005, sc-36033): a table by its name, a row as a row, a
 * lone seat by its own name, and a block by its first and last seat. Seats named alike with a
 * number ("Seat 1" … "Seat 10"), or by a number alone, read by their numbers, the stem said once.
 */
export function servingPlaceWords({ kind, name, seats }: ServingPlace): ServingPlaceWords {
  if (name != null) return kind === 'row' ? { kind: 'row', label: name } : { kind: 'name', name };

  const first = seats[0] ?? '';
  const last = seats.at(-1) ?? first;
  const numbered = seats.map((seat) => NUMBERED.exec(seat.trim()));
  if (seats.length < 2) {
    return numbered[0] != null && numbered[0][1] == null
      ? { kind: 'seat', seat: first.trim() }
      : { kind: 'name', name: first };
  }

  const stem = numbered[0]?.[1] ?? '';
  if (numbered.every((one) => one != null && (one[1] ?? '') === stem)) {
    return {
      kind: 'numbered',
      first: numbered[0]?.[2] ?? first,
      last: numbered.at(-1)?.[2] ?? last,
    };
  }

  return { kind: 'span', first, last };
}
