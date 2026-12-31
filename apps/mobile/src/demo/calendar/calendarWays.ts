import { firstAndLastDay, formatEventClock } from '@soirely/domain';

import { eventHref } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { withFrom } from '../events/opener.ts';
import { overviewNow } from '../overviewStages/overviewWay.ts';
import type { CalEvent } from './calendarSample.ts';
import { shortDay } from './calendarSpeech.ts';
import type { Row } from './dayRules.ts';

export type Way = { href: string } | { says: string };

const daysOf = (event: { startsAt: string; endsAt: string }, timeZone: string) => {
  const { firstDay, lastDay } = firstAndLastDay({ ...event, timeZone });

  return `${firstDay} ${lastDay}`;
};

/** The events' demo keeps other dates and venues under some of the same ids: a page of one of those is another booking's. */
export function hasPage(event: CalEvent): boolean {
  const held = sampleEvent(event.id);

  return (
    held != null &&
    held.status === event.kept &&
    (held.venue?.place ?? null) === event.place &&
    daysOf(held, held.timeZone) === daysOf(event, event.zone)
  );
}

/** Two bookings can have one name, so the venue and the hour are said with it. */
function told({ name, place, startsAt, endsAt, zone }: CalEvent): string {
  const { firstDay } = firstAndLastDay({ startsAt, endsAt, timeZone: zone });
  const starts = formatEventClock(startsAt, zone, 'en-GB');

  return [name, place, `${shortDay(firstDay, firstDay, 'en')} at ${starts}`]
    .filter((part) => part != null)
    .join(', ');
}

export function eventWay(event: CalEvent, now: Date): Way {
  if (!hasPage(event)) return { says: `The demo has no page for ${told(event)}.` };

  return { href: overviewNow(event, now) ?? withFrom(eventHref(event.id), 'calendar') };
}

export function wayOf(row: Row, now: Date): Way {
  if (row.kind === 'meeting') return { href: `/demo/consultations?state=${row.meeting.opens}` };
  if (row.kind === 'event') return eventWay(row.event, now);

  return { says: `The demo has no schedule for ${told(row.milestone.event)}.` };
}
