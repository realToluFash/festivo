export type Sight = 'whole' | 'none';

interface Box {
  top: number;
  tall: number;
}

/** Whether a request's lines can stay at the edge and leave its buttons room under them. Where they can't, the lines scroll away with the card. */
export const linesStay = ({
  lines,
  row,
  tall,
  gap,
}: {
  lines: number;
  row: Box;
  tall: number;
  gap: number;
}) => tall === 0 || gap + lines + row.tall <= tall;

/** Whether a request's buttons stand whole between its own lines and the list's end: in part they are not shown at all. */
export function sightOf({
  card,
  lines,
  row,
  offset,
  tall,
  gap,
  above = 0,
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
  /** How much of the list's top a notice that stays there has. */
  above?: number;
}): Sight {
  if (tall === 0 || row.tall === 0) return 'whole';
  const top = card.top - offset;
  const from = top + lines + row.top;
  const under = linesStay({ lines, row, tall, gap: above + gap })
    ? Math.max(top, above + gap) + lines
    : above;

  return from >= under && from + row.tall <= tall ? 'whole' : 'none';
}
