import { type Milestone, markedMilestones } from '@soirely/domain';

import { type Start, startOf } from '../assistant/assistantModel.ts';
import { type DraftStart, draftStartOf } from '../assistant/draftMessageModel.ts';
import {
  type Access,
  type Fixture,
  NO_BUDGET_ACCESS,
  OWNER_ACCESS,
  WEDDING_FIXTURE,
} from '../assistant/overviewAsk.ts';
import type { HeldDates } from '../doorCode/Inside.tsx';
import { type InsideArea, areasFor, isServiceLevel } from '../doorCode/RedeemModel.ts';
import { type AreaKey, sampleEvent } from '../events/EventsSample.ts';
import { HELD_ACCESS } from '../heldBack/heldAssistant.ts';
import { EVENT } from './stationModel.ts';
import { ORGANISER_EVENT, type WayInOverview } from './wayInShown.ts';

const ZONE = 'Europe/London';
const ROWS_START = '2026-11-07T17:00:00Z';
const ROWS_END = '2026-11-08T01:00:00Z';
const NEXT_MESSAGE = '2026-11-06T10:00:00Z';

/** The row list's event as its card dates it. Sample, never spec. */
const ROW_MILESTONES: readonly Milestone[] = [
  {
    at: ROWS_START,
    title: `${EVENT} starts`,
    note: null,
    owner: 'event',
    area: 'events',
    action: null,
  },
  {
    at: ROWS_END,
    title: `${EVENT} ends`,
    note: null,
    owner: 'event',
    area: 'events',
    action: null,
  },
];

function accessOf(shown: WayInOverview): Access {
  const role = shown.role;
  if (role === 'Lead' || role === 'Admin') return OWNER_ACCESS;
  if (role === 'Can edit') return NO_BUDGET_ACCESS;
  if (shown.page === 'rows' && isServiceLevel(role)) return HELD_ACCESS.service;

  return HELD_ACCESS.view;
}

function fixtureOf(shown: WayInOverview): Fixture {
  const messages = {
    ...WEDDING_FIXTURE.messages,
    ...(shown.now.getTime() < Date.parse(NEXT_MESSAGE)
      ? { nextAt: NEXT_MESSAGE }
      : { scheduled: 0, nextAt: null }),
  };
  if (shown.page === 'organiser') {
    return {
      ...WEDDING_FIXTURE,
      messages,
      dates: WEDDING_FIXTURE.dates.map((date) =>
        date.area === 'events' && Date.parse(date.at) <= shown.now.getTime()
          ? { ...date, standing: 'passed' }
          : date,
      ),
    };
  }

  return {
    ...WEDDING_FIXTURE,
    messages,
    dates: rowDatesOf(shown.now).rows.map(({ milestone, standing, nextUp }) => ({
      at: milestone.at,
      title: milestone.title,
      area: 'events',
      standing,
      nextUp,
    })),
  };
}

/** The row list's own All dates, which its answers count and All dates → opens. */
export function rowDatesOf(now: Date): HeldDates {
  return { now, timeZone: ZONE, rows: markedMilestones(ROW_MILESTONES, now) };
}

const isArea = (area: InsideArea): area is AreaKey & InsideArea => area !== 'checkIn';

export function rowAreasOf(shown: Extract<WayInOverview, { page: 'rows' }>): readonly AreaKey[] {
  return areasFor(shown.role).filter(isArea);
}

/** Who holds `messages.manage`, which the drafting chips need (sc-3994); Can edit keeps it from outside. */
function managesMessages(role: WayInOverview['role']): boolean {
  return role === 'Lead' || role === 'Admin' || role === 'Can edit';
}

function daysOf(shown: WayInOverview): { startsAt: string; endsAt: string } {
  const organiser = shown.page === 'organiser' ? sampleEvent(ORGANISER_EVENT) : null;

  return organiser ?? { startsAt: ROWS_START, endsAt: ROWS_END };
}

/** sc-3983's Assistant, closed, at the top of both Overviews as the product has it (sc-169463), answering only what the person's access reads; Ask is off while there is no connection. */
export function wayInAssistantOf(shown: WayInOverview): { start: Start; draft: DraftStart } {
  const { startsAt, endsAt } = daysOf(shown);

  return {
    start: {
      ...startOf('closed'),
      area: 'overview',
      overview: { fixture: fixtureOf(shown), access: accessOf(shown) },
      offline: shown.offline != null,
    },
    draft: {
      ...draftStartOf('overview'),
      manage: managesMessages(shown.role),
      at: { now: shown.now, startsAt, endsAt },
    },
  };
}
