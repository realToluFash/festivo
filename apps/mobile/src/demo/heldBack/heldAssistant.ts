import { type Start, messagesIn, startOf } from '../assistant/assistantModel.ts';
import { type DraftStart, draftStartOf } from '../assistant/draftMessageModel.ts';
import {
  type Access,
  type Fixture,
  type Overview,
  WEDDING_FIXTURE,
  lateOf,
  summaryOf,
} from '../assistant/overviewAsk.ts';
import { areasFor, type InsideArea } from '../doorCode/RedeemModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { type HeldAsk, type HeldLevel, LEVEL_OF } from './heldBackModel.ts';

/** What each level reads from outside (sc-3984, `EventRole::permissions`): a reading level counts guests and reads the room, the dates and message counts, never the budget or guests' needs; a service level reads the event and its dates. */
export const HELD_ACCESS: Record<HeldLevel, Access> = {
  view: { guests: true, guestsManage: false, seating: true, messages: true, budget: false },
  checks: { guests: true, guestsManage: false, seating: true, messages: true, budget: false },
  service: { guests: false, guestsManage: false, seating: false, messages: false, budget: false },
};

/** The held event's dates, so an answer names the naming day the card shows. Sample, never spec. */
export const HELD_FIXTURE: Fixture = {
  ...WEDDING_FIXTURE,
  event: { status: 'live', timeZone: 'Africa/Lagos' },
  dates: [
    {
      at: '2026-11-20T16:00:00Z',
      title: 'Agree the toasts',
      area: 'seating',
      standing: 'overdue',
      nextUp: true,
    },
    {
      at: '2026-11-22T09:00:00Z',
      title: 'Confirm the cake',
      area: 'vendors',
      standing: 'overdue',
      nextUp: false,
    },
    {
      at: '2026-11-29T11:00:00Z',
      title: 'Ìyá Bọ́lá’s naming day starts',
      area: 'events',
      standing: 'upcoming',
      nextUp: false,
    },
    {
      at: '2026-11-29T17:00:00Z',
      title: 'Ìyá Bọ́lá’s naming day ends',
      area: 'events',
      standing: 'upcoming',
      nextUp: false,
    },
  ],
};

const isArea = (area: InsideArea): area is AreaKey & InsideArea => area !== 'checkIn';

/** The areas an answer's links may open: the level's navigation (`outsidePlaces`), so Messages and Budget read as plain text, and a service level's every area link does. */
export function heldAreas(level: HeldLevel): readonly AreaKey[] {
  return areasFor(LEVEL_OF[level]).filter(isArea);
}

/** sc-3983's assistant over the bare Overview, with sc-147479's two chips and no drafting chip: no outside level holds `messages.manage` (sc-3994). */
export function heldStarts(level: HeldLevel, ask: HeldAsk): { start: Start; draft: DraftStart } {
  const overview: Overview = { fixture: HELD_FIXTURE, access: HELD_ACCESS[level] };
  const turn = ask === 'summary' ? summaryOf(overview) : ask === 'late' ? lateOf(overview) : null;
  const turns = turn == null ? [] : [turn];

  return {
    start: {
      ...startOf('closed'),
      area: 'overview',
      overview,
      open: ask === 'open' || turn != null,
      off: ask === 'off',
      unavailable: ask === 'unavailable',
      turns,
      messages: messagesIn(turns),
    },
    draft: { ...draftStartOf('overview'), manage: false },
  };
}
