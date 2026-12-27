import type { Choice } from '../guestList/guestListRules.ts';
import {
  type Destination,
  hrefOf,
  eventHref,
  stageOf,
  stageStateOf,
} from './overviewStagesRules.ts';
import { type Told, isTheWedding } from './overviewStagesSample.ts';
import { type Seen, eventOf } from './overviewStagesVisit.ts';

export function guestsHref(id: string, filter: Choice | null = null): string {
  const narrowed = filter == null ? '' : `&filter=${filter.toLowerCase()}`;

  return `/demo/guest-list?event=${encodeURIComponent(id)}${narrowed}`;
}

const GUESTS: Partial<Record<Destination, Choice | null>> = {
  guests: null,
  coming: 'coming',
  noReply: 'noReply',
};

export function isOver({ event, now }: Told): boolean {
  return stageOf({ draft: event.status === 'draft', ...event }, now) === 'finished';
}

/** The demo of People has the wedding's own team, and shows a member who only views one person more than the Overview counts. */
function peopleHref(told: Told): string | null {
  return isTheWedding(told.event) && told.reader.edits && !isOver(told)
    ? `/demo/people?event=${encodeURIComponent(told.event.id)}`
    : null;
}

/** Where a press on an event's page goes. Its guests have a list of their own; a finished event's is not drawn. */
export function wayTo(to: Destination, told: Told): string {
  const { id } = told.event;
  const people = to === 'people' ? peopleHref(told) : null;
  if (people != null) return people;
  const filter = GUESTS[to];

  return filter === undefined || isOver(told)
    ? hrefOf(to, told.serviceDemo, id)
    : guestsHref(id, filter);
}

/** Where a row on Events goes: its reply links to the event's guests, the rest of it to its Overview. */
export function rowHref({ told, listOnly }: Seen, filter: Choice | null, guests: boolean): string {
  if (guests) return isOver(told) ? wayTo('guests', told) : guestsHref(told.event.id, filter);

  return listOnly ? hrefOf('overview', null) : eventHref(told.event.id);
}

export interface Route {
  name: string;
  params?: object | undefined;
}

function overviewAt({ name, params }: Route): string | null {
  if (name !== 'overview-stages') return null;
  const { event, state } = (params ?? {}) as { event?: string; state?: string };

  return event ?? eventOf(stageStateOf(state));
}

/** How many pages back the event's Overview is, or null where it is not among those behind this one. */
export function pagesBack(routes: readonly Route[], id: string): number | null {
  const at = routes.map(overviewAt).lastIndexOf(id);

  return at < 0 ? null : routes.length - 1 - at;
}
