import { type Visit, kept } from '../overviewStages/overviewStagesVisit.ts';
import type { Rest } from './addingGuestsRest.ts';
import { type Unsure, turnedBy } from './addingGuestsUnsure.ts';

const NONE: readonly Unsure[] = [];

export function restIn(visit: Visit, id: string): Rest | null {
  return visit.rests[id] ?? null;
}

export function withRest(visit: Visit, id: string, rest: Rest | null): Visit {
  return restIn(visit, id) === rest ? visit : { ...visit, rests: { ...visit.rests, [id]: rest } };
}

/** The saves nobody confirmed, the last one sent first. */
export function unsureIn(visit: Visit, id: string): readonly Unsure[] {
  return visit.unsure[id] ?? NONE;
}

export function withUnsure(visit: Visit, id: string, unsure: readonly Unsure[]): Visit {
  return unsureIn(visit, id) === unsure
    ? visit
    : { ...visit, unsure: { ...visit.unsure, [id]: unsure } };
}

/** The event at a later minute, with every save whose own day is up by then turned. */
export function laterOn(visit: Visit, id: string, now: string): Visit {
  const seen = visit.events[id];
  if (seen == null) return visit;
  const later = kept({ ...visit, now }, id, { told: { ...seen.told, now } });

  return withUnsure(later, id, turnedBy(unsureIn(visit, id), now));
}

/** Out of every event: contacts still to review are let go, and a save nobody confirmed is not. */
export function withoutRests(visit: Visit): Visit {
  return Object.values(visit.rests).every((rest) => rest == null) ? visit : { ...visit, rests: {} };
}
