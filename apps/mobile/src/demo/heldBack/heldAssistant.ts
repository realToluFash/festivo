import { type Milestone as TimelineMilestone, markedMilestones } from '@soirely/domain';

import { type Start, messagesIn, startOf } from '../assistant/assistantModel.ts';
import { type DraftStart, draftStartOf } from '../assistant/draftMessageModel.ts';
import {
  type Access,
  type DateArea,
  type Fixture,
  type Overview,
  WEDDING_FIXTURE,
  lateOf,
  summaryOf,
} from '../assistant/overviewAsk.ts';
import type { HeldDates } from '../doorCode/Inside.tsx';
import { areasFor, type InsideArea } from '../doorCode/RedeemModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { type HeldAsk, type HeldLevel, LEVEL_OF } from './heldBackModel.ts';

/** What each level reads from outside (sc-3984, `Grants::fromOutside`, sc-94342): only the permissions of the areas its level opens, so a reading level counts guests and reads the room and the dates, never messages, the budget or guests' needs; a service level reads the event and its dates. */
export const HELD_ACCESS: Record<HeldLevel, Access> = {
  view: { guests: true, guestsManage: false, seating: true, messages: false, budget: false },
  checks: { guests: true, guestsManage: false, seating: true, messages: false, budget: false },
  service: { guests: false, guestsManage: false, seating: false, messages: false, budget: false },
};

/** The held event, so its All dates is its own and never the Diner's. Sample, never spec. */
export const HELD_EVENT = {
  id: 'evt-iya-bola-naming-day',
  name: 'Ìyá Bọ́lá’s naming day',
  timeZone: 'Africa/Lagos',
} as const;

/** Between the cake and the naming day, so two dates are overdue and two to come. */
export const HELD_NOW = new Date('2026-11-24T10:00:00Z');

/** The held event's milestones as the timeline returns them (sc-3624): the answers count these and its All dates lists them. One overdue date is run of show's, so its link opens Schedule at a reading level and reads as plain text at a service level. Sample, never spec. */
export const HELD_MILESTONES: readonly TimelineMilestone[] = [
  {
    at: '2026-11-20T16:00:00Z',
    title: 'Agree the toasts',
    note: null,
    owner: 'you',
    area: 'schedule',
    action: null,
  },
  {
    at: '2026-11-22T09:00:00Z',
    title: 'Confirm the cake',
    note: null,
    owner: 'you',
    area: 'vendors',
    action: null,
  },
  {
    at: '2026-11-29T11:00:00Z',
    title: 'Ìyá Bọ́lá’s naming day starts',
    note: null,
    owner: 'event',
    area: 'events',
    action: null,
  },
  {
    at: '2026-11-29T17:00:00Z',
    title: 'Ìyá Bọ́lá’s naming day ends',
    note: null,
    owner: 'event',
    area: 'events',
    action: null,
  },
];

const DATE_AREAS: readonly DateArea[] = ['seating', 'schedule', 'vendors', 'events'];
const dateArea = (area: string): DateArea => DATE_AREAS.find((one) => one === area) ?? 'events';

/** The All dates an event's id opens on: the held event's own, and nothing for any other. */
export function heldDatesOf(eventId: string): HeldDates | null {
  if (eventId !== HELD_EVENT.id) return null;

  return {
    now: HELD_NOW,
    timeZone: HELD_EVENT.timeZone,
    rows: markedMilestones(HELD_MILESTONES, HELD_NOW),
  };
}

/** The held event's dates, so an answer names the naming day the card shows and counts what its All dates lists. Sample, never spec. */
export const HELD_FIXTURE: Fixture = {
  ...WEDDING_FIXTURE,
  event: { status: 'live', timeZone: HELD_EVENT.timeZone },
  messages: { ...WEDDING_FIXTURE.messages, nextAt: '2026-11-26T10:00:00Z' },
  dates: markedMilestones(HELD_MILESTONES, HELD_NOW).map(({ milestone, standing, nextUp }) => ({
    at: milestone.at,
    title: milestone.title,
    area: dateArea(milestone.area),
    standing,
    nextUp,
  })),
};

const isArea = (area: InsideArea): area is AreaKey & InsideArea => area !== 'checkIn';

/** The areas an answer's links may open: the level's navigation (`outsidePlaces`), so Messages and Budget read as plain text, and a service level's every area link does. */
export function heldAreas(level: HeldLevel): readonly AreaKey[] {
  return areasFor(LEVEL_OF[level]).filter(isArea);
}

/** sc-3983's assistant over the bare Overview, with sc-147479's two chips and no drafting chip: no outside level holds `messages.manage` (sc-3994). */
export function heldStarts(level: HeldLevel, ask: HeldAsk): { start: Start; draft: DraftStart } {
  const overview: Overview = { fixture: HELD_FIXTURE, access: HELD_ACCESS[level] };
  const turn =
    ask === 'summary' || ask === 'dates'
      ? summaryOf(overview)
      : ask === 'late'
        ? lateOf(overview)
        : null;
  const turns = turn == null ? [] : [turn];

  return {
    start: {
      ...startOf('closed'),
      area: 'overview',
      overview,
      open: ask === 'open' || ask === 'summary' || ask === 'late',
      off: ask === 'off',
      unavailable: ask === 'unavailable',
      turns,
      messages: messagesIn(turns),
    },
    draft: { ...draftStartOf('overview'), manage: false },
  };
}
