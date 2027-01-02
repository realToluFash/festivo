const STANDS = 5;
const OTHERS = 3;

/** Tells a hold's own scrolls from any other. One stray scroll is the list settling as its rows are measured; a run of them is a tap on the status bar or a screen reader. */
export interface Scrolls {
  /** Before a turn: what the turn itself scrolls is nobody's. */
  rests: () => void;
  /** Begins each step. True where the list has scrolled unasked since the last one: the step waits, to see whether that goes on. */
  watches: () => boolean;
  asked: () => void;
  /** True once something other than a hold is scrolling the list. */
  heard: () => boolean;
}

export function scrollsOf(): Scrolls {
  let watching = false;
  let own = false;
  let others = 0;
  let seen = 0;

  return {
    rests: () => {
      watching = false;
    },
    watches: () => {
      own = false;
      if (!watching) {
        watching = true;
        others = 0;
        seen = 0;
      }
      const strayed = others > seen;
      if (!strayed) others = 0;
      seen = others;

      return strayed;
    },
    asked: () => {
      own = true;
      others = 0;
      seen = 0;
    },
    heard: () => {
      if (!watching) return false;
      if (own) {
        own = false;

        return false;
      }
      others += 1;

      return others >= OTHERS;
    },
  };
}

/** The row a hold is bringing into view, until it lets go: whoever ends it can take the row over. */
export interface Holding {
  holds: (index: number) => void;
  row: () => number | null;
  letsGo: () => number | null;
}

export function holdingOf(): Holding {
  let row: number | null = null;

  return {
    holds: (index) => {
      row = index;
    },
    row: () => row,
    letsGo: () => {
      const was = row;
      row = null;

      return was;
    },
  };
}

/** Counts a row's steps in its place, or as near as the list's end lets it come, and is true once it has stood there long enough to let go. While the content still changes its height, rows are being measured and the row can yet move. */
export function standsOf(): (offset: number, tall: number, placed: boolean) => boolean {
  let steps = 0;
  let was: number | null = null;
  let wasTall: number | null = null;

  return (offset, tall, placed) => {
    const still = tall === wasTall && (placed || offset === was);
    steps = still ? steps + 1 : 0;
    was = offset;
    wasTall = tall;

    return steps >= STANDS;
  };
}
