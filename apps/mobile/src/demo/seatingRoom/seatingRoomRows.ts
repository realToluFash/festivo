import type { SeatingPlan } from '@soirely/api-client';

import { type ListRow, listRows } from '../../kit/seatingList.ts';
import { chairPlaces } from '../../kit/seatingRoom.ts';

const WORKED_OUT = new WeakMap<SeatingPlan, readonly ListRow[]>();

/** Every row asks, and at 1,000 guests working them out takes a tenth of a second, so a plan is never changed in place. */
export function rowsOf(plan: SeatingPlan): readonly ListRow[] {
  const known = WORKED_OUT.get(plan);
  if (known != null) return known;
  const rows = listRows(plan);
  WORKED_OUT.set(plan, rows);

  return rows;
}

export function rowOf(plan: SeatingPlan, id: string): ListRow | null {
  return rowsOf(plan).find((row) => row.id === id) ?? null;
}

/** What a place is said to seat counts its unusable chairs too, which are then named after it. */
export function chairsOf({ item }: ListRow): number {
  return chairPlaces(item).length;
}
