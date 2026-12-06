import type { LayoutKind } from '../layout/classify.ts';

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
