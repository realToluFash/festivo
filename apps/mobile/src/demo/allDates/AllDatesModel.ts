import { type MarkedMilestone, type Milestone, markedMilestones } from '@soirely/domain';

import { type Shown, clockOf, eventStateOf, instantOf, shownEvent } from '../events/EventsModel.ts';
import { DINER, sampleEvent } from '../events/EventsSample.ts';
import { seedRunOfShow } from '../events/LiveOneDay.ts';
import { type Told, shownSample } from '../overviewStages/overviewStagesSample.ts';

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

/** The dates of an event opened from its Overview: as it stands there, with every date its Coming up has (sc-190507). */
export function datesOfEvent(told: Told): ReturnType<typeof allDatesOf> {
  const now = new Date(told.now);
  const shown = shownSample(told);
  const closes = (title: string, day: string | null): Milestone[] =>
    day == null
      ? []
      : [
          {
            at: instantOf(day, '23:59', told.event.timeZone),
            title,
            note: null,
            owner: 'automatic',
            area: 'guests',
            action: null,
          },
        ];

  return {
    now,
    shown,
    rows: markedMilestones(
      [
        ...(shown.milestones ?? []),
        ...closes('Picks close', told.picksClose),
        ...closes('Replies close', told.replyBy),
      ],
      now,
      shown.status === 'ended',
    ),
  };
}
