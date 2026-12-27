/** A row as the list lays it out: rows of one shape are taken to be of one height until they are measured. */
export interface Shaped {
  key: string;
  shape: string;
}

export interface RowLayout {
  index: number;
  length: number;
  offset: number;
}

export interface RowHeights {
  headed: (tall: number) => void;
  measured: (row: Shaped, tall: number, across: number) => void;
  layout: (rows: readonly Shaped[], index: number) => RowLayout;
}

/** The heights a long list is laid out by. Left to itself, React Native guesses the rows it has not drawn from an average that moves with each row, and drawing one at the edge can move it out of reach again, without end (sc-190518). Here a row is measured once, and what is guessed for a shape does not change after its first row. */
export function rowHeightsOf(guess: number): RowHeights {
  const known = new Map<string, number>();
  const typical = new Map<string, number>();
  let head = 0;
  let wide = 0;
  let of: readonly Shaped[] | null = null;
  let tops: number[] = [];
  const nameOf = ({ key, shape }: Shaped) => `${key} ${shape}`;
  const tallOf = (row: Shaped) => known.get(nameOf(row)) ?? typical.get(row.shape) ?? guess;

  return {
    headed: (tall) => {
      if (tall === head) return;
      head = tall;
      of = null;
    },
    measured: (row, tall, across) => {
      if (across !== wide) {
        known.clear();
        typical.clear();
        wide = across;
        of = null;
      }
      if (known.get(nameOf(row)) === tall) return;
      known.set(nameOf(row), tall);
      if (!typical.has(row.shape)) typical.set(row.shape, tall);
      of = null;
    },
    layout: (rows, index) => {
      if (of !== rows) {
        let top = head;
        tops = rows.map((row) => {
          const at = top;
          top += tallOf(row);

          return at;
        });
        of = rows;
      }
      const row = rows[index];

      return {
        index,
        length: row == null ? 0 : tallOf(row),
        offset: tops[index] ?? head,
      };
    },
  };
}
