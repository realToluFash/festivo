import { type ColleagueRing } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { createContext, useContext } from 'react';

import { currentLocale } from '../../../i18n/index.ts';

const NO_RINGS: readonly ColleagueRing[] = [];

export const RingsContext = createContext<Readonly<Record<string, readonly ColleagueRing[]>>>({});

export function useRings(id: string): readonly ColleagueRing[] {
  return useContext(RingsContext)[id] ?? NO_RINGS;
}

/** An item's name, then who chose it whole and who chose each of its seats, in the order they chose. */
export function chosenBy(t: TFunction, name: string, rings: readonly ColleagueRing[]): string {
  const names = (some: readonly ColleagueRing[]) =>
    listFormat(currentLocale(), { type: 'conjunction' }).format(some.map((one) => one.name));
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
