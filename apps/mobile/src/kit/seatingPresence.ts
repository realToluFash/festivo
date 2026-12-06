import type { ColleagueRing, OwnChoice, SayChosen } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import type { ListRow } from './seatingList.ts';

/** What the tablet planner has chosen, as the desk tells it (sc-4719): a table, row or seat, or one chair of a table or row. */
export function ownChoiceOf(
  rows: readonly ListRow[],
  chosen: string | null,
  chair: number | null,
): OwnChoice | null {
  const row = rows.find((one) => one.id === chosen);
  if (row == null) return null;

  return { kind: row.item.kind, id: row.id, chair: row.item.kind === 'seat' ? null : chair };
}

/** The first colleague to choose an item, whole or by a chair, is the one its ring shows. */
export function ringedBy(rings: readonly ColleagueRing[] | undefined): ColleagueRing | null {
  return rings?.[0] ?? null;
}

/** The tablet's words for who chose an item or a seat. */
export function sayChosen(t: TFunction): SayChosen {
  return (key, words) => t(`seating.${key}`, words);
}
