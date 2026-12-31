import { firstAndLastDay, formatEventClock } from '@soirely/domain';

import type { Can } from '../eventsHome/eventsHomeRules.ts';
import { EFE, FRESH, HOST } from '../eventsHome/eventsHomeStates.ts';
import { seenOf } from '../eventsHome/eventsHomeTold.ts';
import { noPage, overviewWay } from '../eventsHome/eventsHomeWays.ts';
import type { FromList } from '../overviewStages/overviewStagesVisit.ts';
import { listedAs } from './calendarOpens.ts';
import type { CalEvent, Diary } from './calendarSample.ts';
import { shortDay } from './calendarSpeech.ts';
import type { Row } from './dayRules.ts';

/** `seen` is the event as its own pages have it, at Calendar's minute. */
export type Way = { href: string; seen?: ReturnType<typeof seenOf> } | { says: string };

/** What a row is pressed on. */
export interface PressedOn {
  diary: Diary;
  now: Date;
  creates: boolean;
}

/** The state of Events that has the same bookings, for a link opened with nothing before it. */
export const AS_ON_EVENTS: FromList = { state: 'upcomingTab' };

/** Two bookings can have one name, so the venue and the hour are said with it. */
function told({ name, place, startsAt, endsAt, zone }: CalEvent): string {
  const { firstDay } = firstAndLastDay({ startsAt, endsAt, timeZone: zone });
  const starts = formatEventClock(startsAt, zone, 'en-GB');

  return [name, place, `${shortDay(firstDay, firstDay, 'en')} at ${starts}`]
    .filter((part) => part != null)
    .join(', ');
}

export function eventWay(event: CalEvent, { diary, now, creates }: PressedOn): Way {
  const can: Can = creates ? HOST : EFE;
  const listed = listedAs(event, diary, now);
  if (listed == null) return { says: `The demo has no page for ${told(event)}.` };
  const why = noPage(listed, can);
  if (why != null) return { says: why };

  return {
    href: overviewWay(listed, AS_ON_EVENTS.state),
    seen: seenOf(listed, { now, reads: FRESH, can }),
  };
}

export function wayOf(row: Row, on: PressedOn): Way {
  if (row.kind === 'meeting') return { href: `/demo/consultations?state=${row.meeting.opens}` };
  if (row.kind === 'event') return eventWay(row.event, on);

  return { says: `The demo has no schedule for ${told(row.milestone.event)}.` };
}
