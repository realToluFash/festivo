import type { Href } from 'expo-router';

import { EVENT_AREA, type EventPlace } from './eventNav.ts';

export type UpToEvent = 'back' | 'open';

/** The route param through which Events says which event it shows, for the screens over it to read. */
export const SHOWN_EVENT = 'shown';

/** The route param through which the night's end card asks the event's page to open End now's confirmation (sc-3895). */
export const ASKS_END = 'ask';

const EVENT_PAGE = 'events/[id]/index';

/** The event's own page, by its route's name, so the ‹ label and the way up find the same page (sc-169463). */
export function isEventPage(
  route: { name?: string; params?: unknown } | undefined,
  eventId: string,
): boolean {
  const params = route?.params;

  return (
    route?.name === EVENT_PAGE &&
    typeof params === 'object' &&
    params != null &&
    'id' in params &&
    params.id === eventId
  );
}

/** The event's page, or Events showing it: by the page's own route as well as `shown`, as a page a link opened can be behind with no `shown` (sc-169463). */
function shows(route: { name?: string; params?: unknown } | undefined, eventId: string): boolean {
  const params = route?.params;
  if (typeof params !== 'object' || params == null) return false;
  if (SHOWN_EVENT in params && params[SHOWN_EVENT] === eventId) return true;

  return isEventPage(route, eventId);
}

/** All dates' ‹ Event (sc-18776) and a save on Edit details (sc-21336) end on the event's page, not wherever history leads: back only when the screen directly behind shows this event; otherwise the event is opened in their place. */
export function upToEvent(
  routes: readonly { name?: string; params?: unknown }[],
  index: number,
  eventId: string,
): UpToEvent {
  return index > 0 && shows(routes[index - 1], eventId) ? 'back' : 'open';
}

/** Takes the way `upToEvent` gives, so All dates and Edit details cannot drift apart. */
export function goUpToEvent(
  navigation: {
    getState: () =>
      { routes: readonly { name?: string; params?: unknown }[]; index: number } | undefined;
  },
  router: { back: () => void; replace: (href: `/events/${string}`) => void },
  eventId: string,
): void {
  const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };

  if (upToEvent(routes, index, eventId) === 'back') router.back();
  else router.replace(`/events/${encodeURIComponent(eventId)}`);
}

/** A menu area chosen on All dates or Edit details pops back to the event's page with its params kept, since a pop replaces them: losing Happening now changes the tab Back lands on. */
export function areaParams(
  routes: readonly { name?: string; params?: unknown }[],
  index: number,
  eventId: string,
  area: EventPlace,
): Record<string, string> & { id: string } {
  for (let at = index - 1; at >= 0; at -= 1) {
    const params = routes[at]?.params;

    if (
      typeof params === 'object' &&
      params != null &&
      'id' in params &&
      params.id === eventId &&
      shows(routes[at], eventId)
    ) {
      const kept: Record<string, string> = {};

      for (const [name, value] of Object.entries(params)) {
        if (typeof value === 'string') kept[name] = value;
      }

      return { ...kept, id: eventId, [EVENT_AREA]: area };
    }
  }

  return { id: eventId, [EVENT_AREA]: area };
}

export function goToArea(
  navigation: {
    getState: () =>
      { routes: readonly { name?: string; params?: unknown }[]; index: number } | undefined;
  },
  router: { dismissTo: (href: Href) => void },
  eventId: string,
  area: EventPlace,
): void {
  const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };

  router.dismissTo({ pathname: '/events/[id]', params: areaParams(routes, index, eventId, area) });
}

/** The night's End now: the event's Overview with End now's own confirmation already open (sc-3895). */
export function goToEndNow(
  navigation: {
    getState: () =>
      { routes: readonly { name?: string; params?: unknown }[]; index: number } | undefined;
  },
  router: { dismissTo: (href: Href) => void },
  eventId: string,
): void {
  const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };

  router.dismissTo({
    pathname: '/events/[id]',
    params: { ...areaParams(routes, index, eventId, 'overview'), [ASKS_END]: 'endNow' },
  });
}
