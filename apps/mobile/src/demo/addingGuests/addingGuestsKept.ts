import { type Visit, kept } from '../overviewStages/overviewStagesVisit.ts';
import type { Rest } from './addingGuestsRest.ts';
import { type Unsure, keyOf, turnedBy, without } from './addingGuestsUnsure.ts';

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

export function askingIn(visit: Visit, id: string): readonly Unsure[] {
  return visit.asking[id] ?? NONE;
}

/** Every save now being checked is waited for, whatever becomes of its notice. */
export function withAsking(visit: Visit, id: string): Visit {
  const was = askingIn(visit, id);
  const waited = new Set(was.map(keyOf));
  const more = unsureIn(visit, id).filter(
    (one) => one.stands === 'checking' && !waited.has(keyOf(one)),
  );

  return more.length === 0
    ? visit
    : { ...visit, asking: { ...visit.asking, [id]: [...was, ...more] } };
}

export function withoutAsking(visit: Visit, id: string, key: string): Visit {
  return { ...visit, asking: { ...visit.asking, [id]: without(askingIn(visit, id), key) } };
}

export function unreadIn(visit: Visit, id: string): readonly Unsure[] {
  return visit.unread[id] ?? NONE;
}

export function withUnread(visit: Visit, id: string, unread: readonly Unsure[]): Visit {
  return { ...visit, unread: { ...visit.unread, [id]: unread } };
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
