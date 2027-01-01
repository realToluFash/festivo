export type Sight = 'whole' | 'none';

interface Box {
  top: number;
  tall: number;
}

/** Whether a request's buttons stand whole between its own lines and the list's end: in part they are not shown at all. */
export function sightOf({
  card,
  lines,
  row,
  offset,
  tall,
  gap,
}: {
  card: Box;
  /** How tall the lines are that stay at the edge. */
  lines: number;
  /** The buttons, from the top of what follows those lines. */
  row: Box;
  offset: number;
  /** How much of the list is in view; 0 before it is known. */
  tall: number;
  gap: number;
}): Sight {
  if (tall === 0 || row.tall === 0) return 'whole';
  const top = card.top - offset;
  const from = top + lines + row.top;
  const under = Math.max(top, gap) + lines;

  return from >= under && from + row.tall <= tall ? 'whole' : 'none';
}
