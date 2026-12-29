import { planHref } from '../overviewStages/overviewStagesLinks.ts';
import { type Visit, guestsIn, planIn } from '../overviewStages/overviewStagesVisit.ts';
import { detailsIn } from '../guestPage/guestsKept.ts';
import type { Floor } from './seatingRoomFlow.ts';
import type { SavedNeed, SavedNeeds } from './seatingRoomRules.ts';
import { floorOf } from './seatingRoomStates.ts';
import { NEED_WORDS } from './seatingRoomWords.ts';

function isCued(need: string): need is SavedNeed {
  return need in NEED_WORDS;
}

function needsIn(visit: Visit, id: string): SavedNeeds {
  return Object.fromEntries(
    (guestsIn(visit, id) ?? []).flatMap((guest) => {
      const details = detailsIn(visit, id, guest);

      return [details, ...details.companions]
        .map((one) => [one.id, (one.needs?.access ?? []).filter(isCued)] as const)
        .filter(([, needs]) => needs.length > 0);
    }),
  );
}

/** Seating as this reader finds it, or null where the event has no plan to open for them. */
export function eventFloor(visit: Visit, id: string): Floor | null {
  const told = visit.events[id]?.told;
  const desk = planIn(visit, id);
  if (told == null || desk == null || planHref(told) == null) return null;
  const { edits } = told.reader;
  const floor = floorOf(desk.plan, {
    // Saves are numbered from 1 again, and one answered under the same number would not be made.
    server: { ...desk, kept: {} },
    guests: desk.plan.guests,
    may: { manageSeating: edits, manageGuests: edits },
    needs: needsIn(visit, id),
  });

  return edits ? floor : { ...floor, tab: 'all' };
}
