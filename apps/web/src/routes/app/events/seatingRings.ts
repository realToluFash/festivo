import { type ColleagueRing, type OwnChoice, type SayChosen } from '@soirely/api-client';
import { type TFunction } from 'i18next';
import { createContext, useContext } from 'react';

import { type Panel } from './SeatingParts.tsx';
import { type Anchor } from './seatingPills.ts';

const NO_RINGS: readonly ColleagueRing[] = [];

export const RingsContext = createContext<Readonly<Record<string, readonly ColleagueRing[]>>>({});

export function useRings(id: string): readonly ColleagueRing[] {
  return useContext(RingsContext)[id] ?? NO_RINGS;
}

/** Where the Floor plan placed each stack of colleagues' pills, by its stack's key; null where nothing places them, and each ring draws its pill at its top left. */
export const PillsContext = createContext<ReadonlyMap<string, readonly Anchor[]> | null>(null);

export function usePills(): ReadonlyMap<string, readonly Anchor[]> | null {
  return useContext(PillsContext);
}

/** The desk's words for who chose an item or a seat. */
export function sayChosen(t: TFunction): SayChosen {
  return (key, words) => t(`seating.${key}`, words);
}

/** What the planner at the desk has chosen, as colleagues are told it (sc-4719): one chair of a table, one seat of a row, or the item the panel or the selection leads with. */
export function ownChoiceOf(
  panel: Panel | null,
  lead: { id: string; kind: OwnChoice['kind'] } | null,
): OwnChoice | null {
  if (panel?.kind === 'chair') return { kind: 'table', id: panel.id, chair: panel.seat };
  if (lead == null) return null;

  const seat = panel?.kind === 'row' && panel.id === lead.id ? (panel.seat ?? null) : null;

  return { kind: lead.kind, id: lead.id, chair: seat };
}
