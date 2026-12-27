import { EVENT_AREAS, type EventArea, MORE_EVENT_AREAS } from '@soirely/domain';

/** An event's areas and, after Staff, People (sc-29914): the app's own place, as the web's, outside the shared areas. */
export type EventPlace = EventArea | 'people';

export const EVENT_PLACES: readonly EventPlace[] = EVENT_AREAS.flatMap((area): EventPlace[] =>
  area === 'staff' ? [area, 'people'] : [area],
);

export const MORE_PLACES: readonly EventPlace[] = EVENT_PLACES.filter(
  (place) => place === 'people' || (MORE_EVENT_AREAS as readonly EventPlace[]).includes(place),
);

/** The route param an event's screen reads its area from, so choosing one replaces it and adds nothing to Back. */
export const EVENT_AREA = 'area';

/** The route param Messages opens one conversation from: the Invitation conversation after Make live's Send them (sc-3971). */
export const EVENT_MESSAGE = 'message';

/** The route param Budget opens Who is paying from, as `payers` (sc-30200). */
export const BUDGET_OPENS = 'budget';

/** The route param Guests opens its filter menu's choice from (sc-3786). */
export const GUESTS_FILTER = 'filter';

/** The route param saying the event was opened from Happening now, so Back keeps the tab that was showing. */
export const FROM_HAPPENING_NOW = 'now';

export function areaOf(param: string | undefined): EventPlace {
  return EVENT_PLACES.find((place) => place === param) ?? 'overview';
}

/** The areas an event leaves out of its nav for a member without their read permission. */
export function hiddenPlaces(permissions: readonly string[]): EventPlace[] {
  return [
    ...(permissions.includes('staff.read') ? [] : (['staff'] as const)),
    ...(permissions.includes('seating.read') ? [] : (['seating'] as const)),
    ...(permissions.includes('budget.read') ? [] : (['budget'] as const)),
  ];
}

/** Whether a guest's details carry their Seat card, on a phone (sc-4027) and a tablet (sc-145124): only for a member who may read Seating, so guests.read alone shows no seat. */
export function seatInDetails(permissions: readonly string[]): boolean {
  return permissions.includes('seating.read');
}

export function areaBack(
  area: EventPlace,
  opensGuestOnPhone?: string,
  inEvent = true,
): 'overview' | 'leave' | 'search' {
  if (opensGuestOnPhone != null && (area !== 'staff' || !inEvent)) return 'search';

  return area === 'overview' ? 'leave' : 'overview';
}

/** The parts of an event that open their own edit (sc-48600), Reply by among them (sc-3780). */
export type EditPart =
  'dates' | 'replyBy' | 'venue' | 'hosts' | 'type' | 'currency' | 'name' | 'cover';

/** What a link to /events/<id>/edit?at= opens, in the words the old Edit details took (sc-22103). */
const EDIT_AT: Readonly<Record<string, EditPart>> = {
  starts: 'dates',
  venue: 'venue',
  hosts: 'hosts',
  name: 'name',
  type: 'type',
  currency: 'currency',
};

/** The route param a link to /events/<id>/edit names its part in; the event's screen clears it once the part is open, so a second link opens its own (sc-48600). */
export const EDIT_AT_PARAM = 'at';

/** Marks a link to /events/<id>/edit as opened from a screen in the app, so Cancel goes back to it (sc-48600). */
export const EDIT_LEAVES = 'back';

export function editPartOf(param: string | undefined): EditPart | undefined {
  return param != null && Object.hasOwn(EDIT_AT, param) ? EDIT_AT[param] : undefined;
}

export function eventHref(eventId: string, fromHappeningNow = false): `/events/${string}` {
  const page = `/events/${encodeURIComponent(eventId)}` as const;

  return fromHappeningNow ? `${page}?${FROM_HAPPENING_NOW}=1` : page;
}

/** An event's Guests with a choice in its filter menu, as a figure on Events opens it (sc-3786). */
export function guestsHref(eventId: string, filter: string): `/events/${string}` {
  return `/events/${encodeURIComponent(eventId)}?${EVENT_AREA}=guests&${GUESTS_FILTER}=${encodeURIComponent(filter)}`;
}

/** A card's Change dates opens the event's Dates and Cancel goes back to Events (sc-48600). */
export function changeDatesHref(eventId: string): `/events/${string}` {
  return `/events/${encodeURIComponent(eventId)}/edit?${EDIT_AT_PARAM}=starts&${EDIT_LEAVES}=1`;
}

/** The route param the Budget opens Everything due from: a reminder's Everything due on <event> (sc-102309). */
export const OPENS_DUE = 'due';
