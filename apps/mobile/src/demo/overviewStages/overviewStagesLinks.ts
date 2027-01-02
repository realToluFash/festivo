import { calledOff } from '@soirely/domain';

import type { AreaKey } from '../events/EventsSample.ts';
import type { Choice } from '../guestList/guestListRules.ts';
import { overAt, overOf, withOver } from '../openedFrom.ts';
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

const wordsIn = (language: string) => (language === 'en' ? '' : `&words=${language}`);

/** The Run view over the event's Schedule: the event as it stands there, in place of the night the view's sample is in. */
export function runHref(id: string, language = 'en'): string {
  return `/demo/run-view?event=${encodeURIComponent(id)}${wordsIn(language)}`;
}

/** An area with no page of its own in the uplift yet, in the event's own frame. */
export function areaHref(id: string, area: AreaKey, language = 'en'): string {
  return `/demo/event-area?event=${encodeURIComponent(id)}&area=${area}${wordsIn(language)}`;
}

const AREA_AT: Partial<Record<Destination, AreaKey>> = {
  guests: 'guests',
  coming: 'guests',
  noReply: 'guests',
  menu: 'menu',
  seating: 'seating',
  messages: 'messages',
  schedule: 'schedule',
  staff: 'staff',
  people: 'people',
  budget: 'budget',
  reports: 'reports',
};

const GUESTS: Partial<Record<Destination, Choice | null>> = {
  guests: null,
  coming: 'coming',
  noReply: 'noReply',
};

export function isOver({ event, now }: Told): boolean {
  const dated = { draft: event.status === 'draft', calledOff: calledOff(event), ...event };

  return stageOf(dated, now) === 'finished';
}

/** The demo of People has the wedding's own team, and shows a member who only views one person more than the Overview counts. */
function peopleHref(told: Told): string | null {
  return isTheWedding(told.event) && told.reader.edits && !isOver(told)
    ? `/demo/people?event=${encodeURIComponent(told.event.id)}`
    : null;
}

/** Null where the demo of Seating has no plan of the event's: the notice says what would open. */
export function planHref(told: Told): string | null {
  const { event, seatingDemo, unseated, reader } = told;

  return isTheWedding(event) && seatingDemo && unseated != null && reader.seating && !isOver(told)
    ? `/demo/seating-room?event=${encodeURIComponent(event.id)}`
    : null;
}

/** The event's own dates, in its frame. */
export function datesHref(id: string): string {
  return `/demo/all-dates?event=${encodeURIComponent(id)}`;
}

/** Where a press on an event's page goes. Its guests have a list of their own; a finished event's is not drawn. */
export function wayTo(to: Destination, told: Told): string {
  const { id } = told.event;
  if (to === 'allDates') return datesHref(id);
  const own = to === 'people' ? peopleHref(told) : to === 'seating' ? planHref(told) : null;
  if (own != null) return own;
  const filter = GUESTS[to];
  if (filter !== undefined && !isOver(told)) return guestsHref(id, filter);
  const area = AREA_AT[to];

  return area == null ? hrefOf(to, told.serviceDemo, id) : areaHref(id, area);
}

/** The event's list, from another of its areas. Named afresh each time, so that a list already open behind stands where it was left with no guest's page over it. */
export function listHref(told: Told, asked: number): string {
  const way = wayTo('guests', told);

  return isOver(told) ? way : `${way}&n=${asked}`;
}

/** Where a row on Events goes: its reply links to the event's guests, the rest of it to its Overview. */
export function rowHref({ told, listOnly }: Seen, filter: Choice | null, guests: boolean): string {
  if (guests) return isOver(told) ? wayTo('guests', told) : guestsHref(told.event.id, filter);

  return listOnly ? hrefOf('overview', null, told.event.id) : eventHref(told.event.id);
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

function boxAt({ name, params }: Route): string | null {
  return name === 'write-to-guests' ? ((params as { event?: string })?.event ?? null) : null;
}

/** Never past the page the event in front was opened at, so a visit to an event leaves the one behind it as it was. */
function backTo(
  routes: readonly Route[],
  place: (route: Route) => string | null,
  id: string,
): number | null {
  const places = routes.map((route, at) => (at < overAt(routes) ? null : place(route)));
  const at = places.lastIndexOf(id);

  return at < 0 ? null : places.length - 1 - at;
}

/** How many pages back the event's Overview is, or null where it is not among those behind this one. */
export function pagesBack(routes: readonly Route[], id: string): number | null {
  return backTo(routes, overviewAt, id);
}

/** The same for the event's message box. */
export function boxBack(routes: readonly Route[], id: string): number | null {
  return backTo(routes, boxAt, id);
}

function areaAt({ name, params }: Route): string | null {
  if (name !== 'event-area') return null;
  const { event, area } = (params ?? {}) as { event?: string; area?: string };

  return `${event} ${area}`;
}

/** The same for an area in the event's frame, which then stands as it was left. */
export function areaBack(routes: readonly Route[], id: string, area: AreaKey): number | null {
  return backTo(routes, areaAt, `${id} ${area}`);
}

/** How an area that is opened again in its own page goes there. Over another event's page of that name it is a page of its own. */
export function moveTo(
  routes: readonly Route[],
  name: string,
  href: string,
): { by: 'dismissTo' | 'push'; href: string } {
  const began = overAt(routes);
  const at = routes.findLastIndex((route) => route.name === name);
  const first = routes[began];
  if (first == null) return { by: 'dismissTo', href };
  if (at < began) return { by: 'push', href };

  return { by: 'dismissTo', href: at === began ? withOver(href, overOf(first)) : href };
}
