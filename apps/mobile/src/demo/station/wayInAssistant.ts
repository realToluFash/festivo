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
import type { AreaKey } from '../events/EventsSample.ts';
import { HELD_ACCESS } from '../heldBack/heldAssistant.ts';
import { EVENT } from './stationModel.ts';
import type { WayInOverview } from './wayInShown.ts';

const ZONE = 'Europe/London';

/** The row list's event as its card dates it. Sample, never spec. */
const ROW_MILESTONES: readonly Milestone[] = [
  {
    at: '2026-11-07T17:00:00Z',
    title: `${EVENT} starts`,
    note: null,
    owner: 'event',
    area: 'events',
    action: null,
  },
  {
    at: '2026-11-08T01:00:00Z',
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
  const messages = { ...WEDDING_FIXTURE.messages, nextAt: '2026-11-06T10:00:00Z' };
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

/** sc-3983's Assistant, closed, at the top of both Overviews as the product has it (sc-169463), answering only what the person's access reads; Ask is off while there is no connection. */
export function wayInAssistantOf(shown: WayInOverview): { start: Start; draft: DraftStart } {
  return {
    start: {
      ...startOf('closed'),
      area: 'overview',
      overview: { fixture: fixtureOf(shown), access: accessOf(shown) },
      offline: shown.offline != null,
    },
    draft: {
      ...draftStartOf('overview'),
      manage: shown.role === 'Lead' || shown.role === 'Admin',
    },
  };
}
