import type { LayoutKind } from '../layout/classify.ts';
import { COPIED_FROM } from './eventDuplicate.ts';
import { upToEvent } from './upToEvent.ts';

/** The screens an event's Overview names its ‹ after in sc-83008's own words, another event's page among them, as the bell on an iPad opens one over it (sc-84453); `untitled` is a screen that shows no title, which reads Back (sc-108272). */
export type BackScreen =
  | 'events'
  | 'today'
  | 'calendar'
  | 'search'
  | 'notifications'
  | 'auditLog'
  | 'entry'
  | 'event'
  | 'untitled';

export const BACK_KEY: Record<BackScreen, string> = {
  events: 'eventsScreen.title',
  today: 'todayScreen.tab.today',
  calendar: 'calendar.title',
  search: 'todayScreen.search',
  notifications: 'notifications.heading',
  auditLog: 'auditLog.title',
  entry: 'auditLog.entry',
  event: 'timeline.backToEvent',
  untitled: 'frame.back',
};

const SCREEN_OF_ROUTE: Readonly<Record<string, BackScreen>> = {
  index: 'today',
  'events/index': 'events',
  calendar: 'calendar',
  search: 'search',
  notifications: 'notifications',
  'settings/data-and-control/audit-log': 'auditLog',
  'settings/data-and-control/audit-entry': 'entry',
  'events/[id]/index': 'event',
};

/** Before the app: a route behind the event from signing in or joining is nothing in the app to go back to. */
export const OUTSIDE_THE_APP: ReadonlySet<string> = new Set([
  '(sign-in)',
  'welcome',
  'register',
  'sign-in-code',
  'sign-in-recovery',
  'two-factor-again',
  'lost-two-factor',
  'forgot-password',
  'reset-password',
  'verify-email',
  'verify-phone',
  'complete-profile',
  'phone',
  'd/index',
  'd/[code]',
  'unreachable',
  'join/[token]',
  'oauth/apple/app',
  'oauth/google/app',
  '+native-intent',
]);

/** The route param through which a tablet's Search, which closes its palette before the event opens, passes what was typed. */
export const SEARCHED_FROM = 'searched';

export type EventBack =
  | { screen: BackScreen; way: 'back' }
  | { screen: 'shown'; title: string; way: 'back' }
  | { screen: 'events'; way: 'events' }
  | { screen: 'search'; way: 'search'; term: string };

/** ‹ names the screen behind the event and goes back to it, as the platform's own back does, whichever screen it is: by the title that screen shows at its top, or Back where it shows none (sc-108272). Nothing in the app behind it is the unmatched value: Events, opened afresh. */
export function eventBack(
  routes: readonly { name?: string; key?: string }[],
  index: number,
  searched: string | undefined,
  titleOf: (key: string) => string | null | undefined,
): EventBack {
  if (searched != null && searched !== '')
    return { screen: 'search', way: 'search', term: searched };
  const behind = index > 0 ? routes[index - 1] : undefined;

  if (behind?.name == null || OUTSIDE_THE_APP.has(behind.name))
    return { screen: 'events', way: 'events' };
  if (Object.hasOwn(SCREEN_OF_ROUTE, behind.name))
    return { screen: SCREEN_OF_ROUTE[behind.name] ?? 'untitled', way: 'back' };
  const title = behind.key == null ? null : titleOf(behind.key);

  return title == null || title === ''
    ? { screen: 'untitled', way: 'back' }
    : { screen: 'shown', title, way: 'back' };
}

/** The name ‹ shows for the screen behind: its title, or none for a screen with no title, which reads Back. */
export function backPlace(back: EventBack, t: (key: string) => string): string | null {
  if (back.screen === 'shown') return back.title;

  return back.screen === 'untitled' ? null : t(BACK_KEY[back.screen]);
}

/** On a phone and upright, Refreshing… beside Overview's ‹ gives way and takes its own line above the card, so ‹ is never shrunk or cut (sc-83008, as sc-71821 on Guests). */
export function overviewGivesWay(kind: LayoutKind, overviewBack: boolean): boolean {
  return overviewBack && kind !== 'tabletLandscape';
}

const EVENT_PAGE = 'events/[id]/index';

export interface EventPageUnder {
  at: number;
  searched: string | undefined;
  copiedFrom: string | undefined;
}

function stringParam(params: object, name: string): string | undefined {
  const value: unknown = (params as Record<string, unknown>)[name];

  return typeof value === 'string' ? value : undefined;
}

/** A page pushed inside an event, as the night, Run view and All dates are, draws the ‹ its event's page draws (sc-129079): where that page sits under it, and what it was opened with. Opened with no event page under it, there is none, and ‹ reads Events. */
export function eventPageUnder(
  routes: readonly { name?: string; params?: unknown }[],
  index: number,
  eventId: string,
): EventPageUnder | null {
  for (let at = index; at >= 0; at -= 1) {
    const route = routes[at];
    const params = route?.params;

    if (
      route?.name === EVENT_PAGE &&
      typeof params === 'object' &&
      params != null &&
      stringParam(params, 'id') === eventId
    )
      return {
        at,
        searched: stringParam(params, SEARCHED_FROM),
        copiedFrom: stringParam(params, COPIED_FROM),
      };
  }

  return null;
}

export type EventLeave =
  | { way: 'pop'; count: number }
  | { way: 'open'; eventId: string; above: number }
  | { way: 'search'; term: string; above: number }
  | { way: 'events' };

/** Where the event's ‹ goes from its page or from a page pushed inside it: past the event to the screen behind it, the event this one was duplicated from (sc-22145), or Search or Events opened afresh in its place. `above` counts the pages pushed over the event's page, closed before the event's page is replaced, so the event is not left under the screen opened. */
export function eventLeave(
  routes: readonly { name?: string; key?: string; params?: unknown }[],
  index: number,
  page: EventPageUnder | null,
  titleOf: (key: string) => string | null | undefined,
): { behind: EventBack; original: string | null; go: EventLeave } {
  if (page == null)
    return { behind: { screen: 'events', way: 'events' }, original: null, go: { way: 'events' } };
  const behind = eventBack(routes, page.at, page.searched, titleOf);
  const original = page.copiedFrom == null || page.copiedFrom === '' ? null : page.copiedFrom;
  const above = index - page.at;
  const count = above + 1;

  if (original != null)
    return {
      behind,
      original,
      go:
        upToEvent(routes, page.at, original) === 'back'
          ? { way: 'pop', count }
          : { way: 'open', eventId: original, above },
    };
  if (behind.way === 'back') return { behind, original, go: { way: 'pop', count } };
  if (behind.way === 'search')
    return { behind, original, go: { way: 'search', term: behind.term, above } };

  return { behind, original, go: { way: 'events' } };
}

/** The event's ‹: the screen behind it by name, or Event back to the one it was duplicated from. */
export function leaveLabel(
  behind: EventBack,
  original: string | null,
  t: (key: string) => string,
): { label: string; orBack?: { place: string | null; plain: string } } {
  if (original != null) return { label: t(BACK_KEY.event) };
  const place = backPlace(behind, t);

  return { label: place ?? t('frame.back'), orBack: { place, plain: t('frame.back') } };
}
