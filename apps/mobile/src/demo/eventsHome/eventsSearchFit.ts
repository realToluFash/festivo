import { tokens } from '../../theme/tokens.ts';

export const HINT = 16;
const FIELD_SIDES = 2 * tokens.spacePillEnd + tokens.spaceMd;
const CLEAR = tokens.sizeHit - tokens.spaceMd;
const FILTER_SIDES = tokens.spacePillEnd + tokens.spaceLg + 2 * tokens.spaceSm;

/** Whether the filter goes under the field, as it does where the field would lose its own hint, or once a filter is chosen the button that clears it too; and the hint's size, stepped down in a field that is still too narrow. */
export function searchFit({
  row,
  hint,
  filter,
  marks,
  chosen,
}: {
  row: number;
  /** Null until it is measured, as the filter's words are. */
  hint: number | null;
  filter: number | null;
  marks: { search: number; filter: number; down: number };
  chosen: boolean;
}): { under: boolean; size: number } {
  if (row === 0 || hint == null || filter == null) return { under: false, size: HINT };
  const field = FIELD_SIDES + marks.search + hint + (chosen ? CLEAR : 0);
  const button = FILTER_SIDES + marks.filter + filter + marks.down;
  const under = field + tokens.spaceSm + button > row;

  return {
    under,
    size: under ? HINT * Math.min(1, (row - FIELD_SIDES - marks.search) / hint) : HINT,
  };
}
