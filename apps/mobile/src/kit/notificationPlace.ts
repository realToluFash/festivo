import type { Href } from 'expo-router';

import { SECTION_HREF } from './appNav.ts';
import { ASK_ON_ARRIVAL, REMINDER_DAY } from './cantMakeIt.ts';
import { EVENT_AREA, GUESTS_FILTER } from './eventNav.ts';
import { GUESTS_SINCE } from './guestChanges.ts';

/** The server writes the web's path; the app opens its own screen for it, or stays in the bell when it has none. The Staff area is a tablet's alone (sc-97614): a phone opens the event's Overview for it (sc-112423). */
export function appPlace(place: string | null, tablet = false): Href | null {
  if (place == null) return null;

  const event = /^\/app\/events\/([^/?#]+)$/.exec(place);
  if (event?.[1] != null) return `/events/${event[1]}`;
  const messages = /^\/app\/events\/([^/?#]+)\/messages$/.exec(place);
  if (messages?.[1] != null) return `/events/${messages[1]}?${EVENT_AREA}=messages` as Href;
  const staff = /^\/app\/events\/([^/?#]+)\/staff$/.exec(place);
  if (staff?.[1] != null)
    return tablet ? (`/events/${staff[1]}?${EVENT_AREA}=staff` as Href) : `/events/${staff[1]}`;
  const myNight = /^\/app\/events\/([^/?#]+)\/my-night(?:\?day=(\d{4}-\d{2}-\d{2}))?$/.exec(place);
  if (myNight?.[1] != null)
    return myNight[2] == null
      ? `/events/${myNight[1]}/my-night`
      : (`/events/${myNight[1]}/my-night?${REMINDER_DAY}=${myNight[2]}` as Href);
  const track = /^\/app\/events\/([^/?#]+)\/schedule\?track=([^&#]*)$/.exec(place);
  if (track?.[1] != null && track[2] != null)
    return `/events/${track[1]}/night?track=${track[2]}` as Href;
  const changed = /^\/app\/events\/([^/?#]+)\/guests\?filter=changed&since=([^&#]*)$/.exec(place);
  if (changed?.[1] != null && changed[2] != null)
    return `/events/${changed[1]}?area=guests&filter=changed&since=${changed[2]}` as Href;
  const enquiry = /^\/app\/enquiries\/([^/?#]+)(?:\?tell=([^&#]+))?$/.exec(place);
  if (enquiry?.[1] != null)
    return (
      enquiry[2] == null
        ? `/enquiries/${enquiry[1]}`
        : `/enquiries/${enquiry[1]}?tell=${enquiry[2]}`
    ) as Href;
  const due = /^\/app\/due\/([^/?#]+)$/.exec(place);
  if (due?.[1] != null) return `/due/${due[1]}` as Href;
  if (place === '/app/events') return '/events';
  if (place === '/app/account/notifications') return SECTION_HREF.notifications;

  return null;
}

/** A notification for the event already open opens no second copy of it (sc-84453): the open page takes the area it names, Overview unless it names one. Any other place is pushed. */
export function sameEventParams(
  place: Href,
  pathname: string,
): Record<string, string | undefined> | null {
  if (typeof place !== 'string') return null;
  const [path = '', query = ''] = place.split('?');
  if (!path.startsWith('/events/') || path !== pathname) return null;
  const params = new URLSearchParams(query);

  return {
    [EVENT_AREA]: params.get(EVENT_AREA) ?? undefined,
    [GUESTS_FILTER]: params.get(GUESTS_FILTER) ?? undefined,
    [GUESTS_SINCE]: params.get(GUESTS_SINCE) ?? undefined,
  };
}

/** What a tap in the bell does: only the popover over an event's page sets that page's params instead of pushing a second copy (sc-84453). */
export function bellOpens(
  place: Href,
  pathname: string,
  kind: 'screen' | 'popover' | 'framed',
): { push: Href } | { setParams: Record<string, string | undefined> } {
  const here = kind === 'popover' ? sameEventParams(place, pathname) : null;

  return here == null ? { push: place } : { setParams: here };
}

/** S3's Can't make it opens Your night as its tap does, asking at once when that day has one shift still to mark (sc-112423). */
export function askingAt(place: Href): Href {
  if (typeof place !== 'string' || !/^\/events\/[^/?#]+\/my-night(\?|$)/.test(place)) return place;

  return `${place}${place.includes('?') ? '&' : '?'}${ASK_ON_ARRIVAL}=1` as Href;
}

/** A move or cancel notice opens its consultation with the notice's words above the page (sc-37133). */
export function withNotice(place: Href, words: string | null | undefined): Href {
  if (typeof place !== 'string' || words == null || words === '') return place;
  if (!/^\/enquiries\/[^/?#]+\?tell=/.test(place)) return place;

  return `${place}&notice=${encodeURIComponent(words)}` as Href;
}
