import type { SeatingPlan, SectionColour } from '@soirely/api-client';

import { type ListRow, type ListTab, tabRows } from '../../kit/seatingList.ts';
import { rowsOf } from './seatingRoomRows.ts';

/** `section` is an id, null for all of them, and NO_SECTION for what stands in none. */
export interface PlaceFilter {
  show: ListTab;
  section: string | null;
}

export const EVERYWHERE: PlaceFilter = { show: 'all', section: null };
export const NO_SECTION = 'none';

function inSection(rows: readonly ListRow[], section: string | null): ListRow[] {
  return rows.filter(
    ({ item }) => section == null || (item.one.sectionId ?? NO_SECTION) === section,
  );
}

export function placesShown(plan: SeatingPlan, { show, section }: PlaceFilter): ListRow[] {
  return tabRows(inSection(rowsOf(plan), section), show);
}

export function filtersOn({ show, section }: PlaceFilter): number {
  return Number(show !== 'all') + Number(section != null);
}

/** How many each way of showing would leave, in the section that is chosen. */
export function showCounts(plan: SeatingPlan, section: string | null): Record<ListTab, number> {
  const rows = inSection(rowsOf(plan), section);
  const many = (tab: ListTab) => tabRows(rows, tab).length;

  return { all: many('all'), space: many('space'), full: many('full') };
}

export interface SectionChoice {
  id: string;
  name: string | null;
  colour: SectionColour | null;
  count: number;
}

export function sectionChoices(plan: SeatingPlan): SectionChoice[] {
  const rows = rowsOf(plan);
  const many = (id: string) => inSection(rows, id).length;
  const loose = many(NO_SECTION);

  return [
    ...plan.sections.map(({ id, name, colour }) => ({ id, name, colour, count: many(id) })),
    ...(loose > 0 && plan.sections.length > 0
      ? [{ id: NO_SECTION, name: null, colour: null, count: loose }]
      : []),
  ];
}
