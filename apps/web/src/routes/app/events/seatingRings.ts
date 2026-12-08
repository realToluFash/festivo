import { type ColleagueRing, type SayChosen } from '@soirely/api-client';
import { type TFunction } from 'i18next';
import { createContext, useContext } from 'react';

const NO_RINGS: readonly ColleagueRing[] = [];

export const RingsContext = createContext<Readonly<Record<string, readonly ColleagueRing[]>>>({});

export function useRings(id: string): readonly ColleagueRing[] {
  return useContext(RingsContext)[id] ?? NO_RINGS;
}

/** The desk's words for who chose an item or a seat. */
export function sayChosen(t: TFunction): SayChosen {
  return (key, words) => t(`seating.${key}`, words);
}
