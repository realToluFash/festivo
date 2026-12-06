import type { ColleagueRing, OwnChoice } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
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

/** An item's name, then who chose it whole and who chose each of its chairs, in the order they chose. */
export function chosenBy(
  t: TFunction,
  locale: string,
  name: string,
  rings: readonly ColleagueRing[],
): string {
  const names = (some: readonly ColleagueRing[]) =>
    listFormat(locale, { type: 'conjunction' }).format(some.map((one) => one.name));
  const whole = rings.filter((one) => one.chair == null);
  const seats = [...new Set(rings.flatMap((one) => (one.chair == null ? [] : [one.chair])))];

  return seats.reduce(
    (said, seat) =>
      t('seating.seatChosenBy', {
        name: said,
        seat,
        by: names(rings.filter((one) => one.chair === seat)),
      }),
    whole.length === 0 ? name : t('seating.chosenBy', { name, by: names(whole) }),
  );
}

/** A chair's own name and who chose that chair. */
export function chairChosenBy(
  t: TFunction,
  locale: string,
  name: string,
  rings: readonly ColleagueRing[],
  seat: number,
): string {
  const by = rings.filter((one) => one.chair === seat);

  return by.length === 0
    ? name
    : t('seating.chosenBy', {
        name,
        by: listFormat(locale, { type: 'conjunction' }).format(by.map((one) => one.name)),
      });
}
