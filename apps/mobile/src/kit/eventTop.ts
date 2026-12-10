import type { OrganisationEvent } from '@soirely/api-client';
import type { EventPhase } from '@soirely/domain';
import type { router } from 'expo-router';

import type { LayoutKind } from '../layout/classify.ts';
import { DESTINATION_HREF } from './appNav.ts';
import type { EventPlace } from './eventNav.ts';
import type { Opened } from './eventsOpen.ts';
import { type Shown, listEventOf, shownEvent } from './eventsList.ts';

export interface EventTop {
  /** The event's areas head the page from the moment it opens, and stay over a failed load; a missing event has none. */
  inEvent: boolean;
  /** No title heads the page: Overview's card names it once the event loads, and no area is titled while the event loads or after it failed, as the demo's loading frame titles none (sc-133431). */
  cardNamed: boolean;
  /** Upright, the area names itself at the head of its scroll, under the demo's ‹ Events row, once the event has loaded. */
  areaTitled: boolean;
  /** Who draws ‹ in the frame: the phone's back row, and upright the row it shares with the bell. */
  frameBack: 'area' | 'events' | null;
}

/** An event's page's top as the demo's EventFrame draws it, in every phase, while the event loads and when the load failed (sc-30413, sc-80863). */
export function eventTop(kind: LayoutKind, area: EventPlace, opened: Opened['kind']): EventTop {
  const portrait = kind === 'tabletPortrait';
  const inEvent = opened !== 'notFound';

  // A missing event stands in the Events frame with its own Back to Events, as the demo's deleted event does (sc-1468, sc-80863).
  if (!inEvent) return { inEvent, cardNamed: true, areaTitled: false, frameBack: null };

  const titled = area !== 'overview' && opened === 'loaded';

  return {
    inEvent,
    cardNamed: !titled,
    areaTitled: portrait && titled,
    frameBack: kind === 'phone' ? 'area' : portrait ? 'events' : null,
  };
}

/** A missing event's Back to Events opens the Events of the organisation still worked in, whatever the link was opened over (sc-80863). */
export function backToEvents(nav: Pick<typeof router, 'dismissTo'>): void {
  nav.dismissTo(DESTINATION_HREF.events);
}

/** The iPad sidebar's card: sunk (null) until the event and its phase are read. */
export function sidebarCardOf(
  event: OrganisationEvent | null,
  phase: EventPhase | null,
): Shown | null {
  return event == null || phase == null
    ? null
    : shownEvent(listEventOf({ ...event, milestones: null }), phase);
}
