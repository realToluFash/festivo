import type { LayoutKind } from '../layout/classify.ts';

/** The screens an event's Overview names its ‹ after (sc-83008), another event's page among them, as the bell on an iPad opens one over it (sc-84453), and any other screen a push or a link opened it over (sc-102662), named by its title where it has one here, else `untitled`, which reads Back (sc-108272). */
export type BackScreen =
  | 'events'
  | 'today'
  | 'calendar'
  | 'search'
  | 'notifications'
  | 'auditLog'
  | 'entry'
  | 'event'
  | 'whosHere'
  | 'settings'
  | 'members'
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
  whosHere: 'whosHere.title',
  settings: 'settings.title',
  members: 'membersScreen.title',
  untitled: 'frame.back',
};

/** An event's Who's here, a route name that a realtime topic's check would otherwise take for a topic written by hand. */
export const WHOS_HERE_ROUTE = `${'events/[id]'}/whos-here`;

const SCREEN_OF_ROUTE: Readonly<Record<string, BackScreen>> = {
  index: 'today',
  'events/index': 'events',
  calendar: 'calendar',
  search: 'search',
  notifications: 'notifications',
  'settings/data-and-control/audit-log': 'auditLog',
  'settings/data-and-control/audit-entry': 'entry',
  'events/[id]/index': 'event',
  [WHOS_HERE_ROUTE]: 'whosHere',
  'settings/index': 'settings',
  'settings/members': 'members',
};

/** Before the app: a route behind the event from signing in or joining is nothing in the app to go back to. */
const OUTSIDE_THE_APP: ReadonlySet<string> = new Set([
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
  'join/[token]',
  'oauth/apple/app',
  '+native-intent',
]);

/** The route param through which a tablet's Search, which closes its palette before the event opens, passes what was typed. */
export const SEARCHED_FROM = 'searched';

export type EventBack =
  | { screen: BackScreen; way: 'back' }
  | { screen: 'events'; way: 'events' }
  | { screen: 'search'; way: 'search'; term: string };

/** ‹ names the screen behind the event and goes back to it, as the platform's own back does, whichever screen it is: one with no name here reads Back (sc-108272). Nothing in the app behind it is the unmatched value: Events, opened afresh. */
export function eventBack(
  routes: readonly { name?: string }[],
  index: number,
  searched: string | undefined,
): EventBack {
  if (searched != null && searched !== '')
    return { screen: 'search', way: 'search', term: searched };
  const behind = index > 0 ? routes[index - 1]?.name : undefined;

  if (behind == null || OUTSIDE_THE_APP.has(behind)) return { screen: 'events', way: 'events' };

  return {
    screen: (Object.hasOwn(SCREEN_OF_ROUTE, behind) ? SCREEN_OF_ROUTE[behind] : null) ?? 'untitled',
    way: 'back',
  };
}

/** The name ‹ shows for the screen behind: its title, or none for a screen with no title here, which reads Back. */
export function backPlace(screen: BackScreen, t: (key: string) => string): string | null {
  return screen === 'untitled' ? null : t(BACK_KEY[screen]);
}

/** On a phone and upright, Refreshing… beside Overview's ‹ gives way and takes its own line above the card, so ‹ is never shrunk or cut (sc-83008, as sc-71821 on Guests). */
export function overviewGivesWay(kind: LayoutKind, overviewBack: boolean): boolean {
  return overviewBack && kind !== 'tabletLandscape';
}
