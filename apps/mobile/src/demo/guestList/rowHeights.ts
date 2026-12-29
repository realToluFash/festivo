export interface Shape {
  /** What gives the row its height, apart from how its words wrap. */
  shape: string;
  /** Its height until a row of that shape is measured. */
  guess: number;
}

/** A row as the list lays it out: rows of one shape are taken to be of one height until they are measured. */
export interface Shaped extends Shape {
  key: string;
}

const FIXED = 17;

/** A row's height at the usual text size, brought to another: its padding and its line stay as they are. */
export function guessedAt(usual: number, scale: number): number {
  return FIXED + (usual - FIXED) * scale;
}

/** A row as it is laid out closed, whether or not it is open now. */
export function closedRow(key: string, { shape, guess }: Shape, scale: number): Shaped {
  return { key, shape, guess: guessedAt(guess, scale) };
}

export interface RowLayout {
  index: number;
  length: number;
  offset: number;
}

export interface RowHeights {
  headed: (tall: number) => void;
  measured: (row: Shaped, tall: number, across: number, scale: number) => void;
  /** How tall one row is at a text size, drawn or not. */
  tall: (row: Shaped, scale: number) => number;
  layout: (rows: readonly Shaped[], index: number) => RowLayout;
  /** The row a line across the list's content falls on, or null above the first. */
  at: (rows: readonly Shaped[], line: number) => number | null;
}

/** The heights a long list is laid out by, from `top`. Left to itself, React Native guesses the rows it has not drawn from an average that moves with each row, and drawing one at the edge can move it out of reach again, without end (sc-190518). Here a row is measured once, and what is guessed for a shape does not change after its first row. iOS can lay the rows out at a new text size before the list hears of it, so the lists key each measured row on the scale: it is drawn anew and reports again. */
export function rowHeightsOf(top: number): RowHeights {
  const known = new Map<string, number>();
  const typical = new Map<string, number>();
  let head = top;
  let wide = 0;
  let sized = 1;
  let of: readonly Shaped[] | null = null;
  let tops: number[] = [];
  const lay = (rows: readonly Shaped[]) => {
    if (of === rows) return;
    let next = head;
    tops = rows.map((row) => {
      const at = next;
      next += tallOf(row);

      return at;
    });
    of = rows;
  };
  const nameOf = ({ key, shape }: Shaped) => `${key} ${shape}`;
  const tallOf = (row: Shaped) => known.get(nameOf(row)) ?? typical.get(row.shape) ?? row.guess;

  return {
    headed: (tall) => {
      if (top + tall === head) return;
      head = top + tall;
      of = null;
    },
    measured: (row, tall, across, scale) => {
      if (across !== wide || scale !== sized) {
        known.clear();
        typical.clear();
        wide = across;
        sized = scale;
        of = null;
      }
      if (known.get(nameOf(row)) === tall) return;
      known.set(nameOf(row), tall);
      if (!typical.has(row.shape)) typical.set(row.shape, tall);
      of = null;
    },
    tall: (row, scale) => (scale === sized ? tallOf(row) : row.guess),
    layout: (rows, index) => {
      lay(rows);
      const row = rows[index];

      return {
        index,
        length: row == null ? 0 : tallOf(row),
        offset: tops[index] ?? head,
      };
    },
    at: (rows, line) => {
      lay(rows);
      const at = tops.findLastIndex((top) => top <= line + 1);

      return at < 0 ? null : at;
    },
  };
}
