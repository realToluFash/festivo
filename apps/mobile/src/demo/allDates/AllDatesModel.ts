import { type MarkedMilestone, markedMilestones } from '@soirely/domain';

import { type Shown, clockOf, eventStateOf, shownEvent } from '../events/EventsModel.ts';
import { DINER, sampleEvent } from '../events/EventsSample.ts';
import { seedRunOfShow } from '../events/LiveOneDay.ts';

/** The board's rows from its own ?state=, so it draws the same opened by its link as reached from Coming up (sc-135815). ?event= is the event it opens on, the Diner unless the assistant's All dates action names another (sc-147479). */
export function allDatesOf(
  state: string | undefined,
  event?: string,
): {
  now: Date;
  shown: Shown;
  rows: MarkedMilestone[];
} {
  seedRunOfShow(state ?? null);
  const now = clockOf(eventStateOf(state));
  const shown = shownEvent(sampleEvent(event) ?? DINER, now);

  return {
    now,
    shown,
    rows: markedMilestones(shown.milestones ?? [], now, shown.status === 'ended'),
  };
}
