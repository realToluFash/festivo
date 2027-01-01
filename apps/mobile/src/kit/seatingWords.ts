import type {
  MeasurementSystem,
  SeatNowAt,
  SeatingPlan,
  SectionContents,
} from '@soirely/api-client';
import { feetAndInchesOf, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { ListRow } from './seatingList.ts';

const SHAPE_KEY = {
  round: 'seating.shapeRound',
  rectangular: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
} as const;

export function placeName(t: TFunction, row: ListRow): string {
  return row.item.kind === 'row'
    ? t('seating.rowName', { label: row.item.one.label })
    : row.item.one.name;
}

export function placeOccupancySaid(
  t: TFunction,
  name: string,
  { taken, seats }: Pick<ListRow, 'taken' | 'seats'>,
): string {
  const key = seats === 1 ? 'seating.singleSeatPlaceSaid' : 'seating.placeSaid';
  return t(key, { name, count: taken, seats });
}

/** Where `seating_seat_taken` says a colleague has seated the guest (sc-145506). */
export function nowAtName(t: TFunction, at: SeatNowAt | undefined): string | undefined {
  if (at == null) return undefined;
  return at.kind === 'row' ? t('seating.rowName', { label: at.name }) : at.name;
}

export function kindWords(t: TFunction, row: ListRow): string {
  if (row.item.kind === 'table') return t(SHAPE_KEY[row.item.one.shape]);
  return t(row.item.kind === 'row' ? 'seating.menuRow' : 'seating.singleSeat');
}

export function sectionWords(t: TFunction, plan: SeatingPlan, row: ListRow): string {
  return (
    plan.sections.find((section) => section.id === row.item.one.sectionId)?.name ??
    t('seating.noSection')
  );
}

/** A named section's colour and tables, always, and its seats above zero (sc-3998). */
export function sectionLine(
  t: TFunction,
  { colour, tables, seats }: SeatingPlan['sections'][number],
): string {
  return [
    t(`seating.colours.${colour}`),
    t('seating.summaryTables', { count: tables }),
    ...(seats > 0 ? [t('seating.seatsCount', { count: seats })] : []),
  ].join(' · ');
}

/** What stands in no section, leaving out whatever there is none of. */
export function noSectionLine(
  t: TFunction,
  { tables, rows, singleSeats, seats }: SectionContents,
): string {
  return [
    ...(tables > 0 ? [t('seating.summaryTables', { count: tables })] : []),
    ...(rows > 0 ? [t('seating.countRows', { count: rows })] : []),
    ...(singleSeats > 0 ? [t('seating.countSingleSeats', { count: singleSeats })] : []),
    ...(seats > 0 ? [t('seating.seatsCount', { count: seats })] : []),
  ].join(' · ');
}

/** The first three names, then how many more. */
export function namesWords(t: TFunction, row: ListRow): string | null {
  const names = row.seated.filter((name) => name !== '');

  if (names.length === 0) return null;
  const more = row.taken - 3;
  const first = names.slice(0, 3).join(', ');

  return more > 0 ? t('seating.listAndMore', { names: first, count: more }) : first;
}

export function sideWords(
  t: TFunction,
  locale: string,
  cm: number,
  system: MeasurementSystem,
): string {
  const unit = (name: 'meter' | 'foot' | 'inch', value: number) =>
    numberFormat(locale, { style: 'unit', unit: name, maximumFractionDigits: 2 }).format(value);

  if (system === 'metric') return unit('meter', cm / 100);
  const { feet, inches } = feetAndInchesOf(cm, 'nearest');

  return inches === 0
    ? unit('foot', feet)
    : t('seating.feetInches', { feet: unit('foot', feet), inches: unit('inch', inches) });
}

export function freeWords(t: TFunction, plan: SeatingPlan, row: ListRow): string {
  return t('seating.freeLine', { section: sectionWords(t, plan, row), count: row.free });
}
