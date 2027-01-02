import type { TFunction } from 'i18next';

import type { CoverLayout } from '../../components/TodayCover.tsx';
import type { FrameIn } from '../assistant/assistantModel.ts';

/** What an event's Overview was pushed over (sc-83008). Navigation state, never the API's: the app knows it from where the person tapped. */
export const OPENERS = [
  'events',
  'happeningNow',
  'today',
  'todayNew',
  'calendar',
  'calendarNew',
  'search',
  'notifications',
  'audit',
  'whosHere',
  'settings',
  'untitled',
  'eventBell',
  'eventBellGone',
  'outside',
  'notificationStart',
  'signIn',
] as const;
export type Opener = (typeof OPENERS)[number];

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
  untitled: 'frame.back',
};

/** The event the bell was opened over on an iPad (sc-84453), at the area it showed with its filter set; the board's second one was deleted while the new event was open. */
export const EVENT_BEHIND = '/demo/events/evt-party-2?area=guests&filter=coming';
const EVENT_BEHIND_GONE = '/demo/events/evt-party-2?area=guests&state=eventDeleted';

export const BACK_HREF: Record<BackScreen, string> = {
  events: '/demo/events',
  today: '/demo/today',
  calendar: '/demo/calendar',
  search: '/demo/search',
  notifications: '/demo/bell',
  auditLog: '/demo/settings/data-and-control/audit-log',
  entry: '/demo/settings/data-and-control/audit-log',
  event: EVENT_BEHIND,
  whosHere: '/demo/whos-here',
  settings: '/demo/settings',
  untitled: '/demo',
};

const SPEAKS: readonly BackScreen[] = ['events', 'today', 'calendar'];

/** Where a screen opens in the language of the event it is gone to from: those with more than one take it as ?words= (sc-190507). */
export function backHref(screen: BackScreen, language: FrameIn = 'en'): string {
  const href = BACK_HREF[screen];

  return language === 'en' || !SPEAKS.includes(screen) ? href : `${href}?words=${language}`;
}

/** The name ‹ shows for the screen behind the event: that screen's own title, or none for a screen that has no title, which reads Back (sc-108272). */
export function backName(screen: BackScreen, words: (key: string) => string): string | null {
  return screen === 'untitled' ? null : words(BACK_KEY[screen]);
}

/** The language ‹ speaks: the demo's Spanish when chosen, else the frame's own, so a French frame names its opener in French (sc-3983, qa3's #192295). */
export function backLanguageOf(spanish: boolean, frameIn: FrameIn): FrameIn | 'es' {
  return spanish ? 'es' : frameIn;
}

export interface BackWords {
  name: string | null;
  short: string;
  heard: string;
}

/** ‹'s name, the Back it falls to where the name will not sit whole, and what a screen reader hears. */
export function backWordsOf(name: string | null, words: TFunction): BackWords {
  return {
    name,
    short: words('frame.back'),
    heard: name == null ? words('frame.back') : words('frame.backTo', { place: name }),
  };
}

/** sc-3983, Clarified 18 Dec: on a phone's tab root ‹ reads Overview and opens the same event's Overview, as the product has it until sc-190507; on Overview itself, and on a tablet, ‹ is the opener's. */
export function tabBackGoesTo(
  tabBack: 'opener' | 'overview',
  layout: CoverLayout,
  at: string,
): 'overview' | 'opener' {
  return tabBack === 'overview' && layout === 'phone' && at !== 'overview' ? 'overview' : 'opener';
}

export interface Opened {
  opener: Opener | null;
  pushed: boolean;
  term: string | null;
  spanish: boolean;
  refreshing: boolean;
  /** The board's bell over the event already open, open as the page loads (sc-84453). */
  bell?: boolean;
}

export function openerOf(value: string | undefined): Opener | null {
  return OPENERS.find((opener) => opener === value) ?? null;
}

/** The screen behind the event, whichever it is, since a push or a link opens over any screen (sc-102662, sc-108272). New event gives its place to the event it made, so ‹ names what New event was opened from. The audit log shows an entry beside itself on an iPad and as its own screen on a phone, one level below the log (sc-611). On an iPad the bell is a popover that closes as the event opens (sc-83081), so ‹ names the screen it was over, Today here. Nothing in the app behind it, the unmatched value, is Events, as today. */
export function backScreenOf(opener: Opener | null, layout: CoverLayout): BackScreen {
  switch (opener) {
    case 'today':
    case 'todayNew':
      return 'today';
    case 'calendar':
    case 'calendarNew':
      return 'calendar';
    case 'search':
      return 'search';
    case 'notifications':
      return layout === 'phone' ? 'notifications' : 'today';
    case 'audit':
      return layout === 'phone' ? 'entry' : 'auditLog';
    case 'eventBell':
    case 'eventBellGone':
      return layout === 'phone' ? 'notifications' : 'event';
    case 'whosHere':
    case 'settings':
    case 'untitled':
      return opener;
    default:
      return 'events';
  }
}

/** Whether something in the app is behind the event, so the platform's own back and ‹ both return to it. */
export function opensOver(opener: Opener | null): boolean {
  return (
    opener != null && opener !== 'outside' && opener !== 'notificationStart' && opener !== 'signIn'
  );
}

/** The query a screen of the demo adds when it pushes an event over itself, so ‹ can go back to it rather than to the screen it names. */
export function openedOver(opener: Opener): Record<string, string> {
  return { from: opener, pushed: '1' };
}

export function withFrom(href: string, opener: Opener): string {
  return `${fromOnly(href, opener)}&pushed=1`;
}

function fromOnly(href: string, opener: Opener): string {
  return `${href}${href.includes('?') ? '&' : '?'}from=${opener}`;
}

/** On an iPad an event opened from the bell over another event's page goes back to that event (sc-84453); a phone's bell is its own screen, so it is not offered there. */
export function openersFor(layout: CoverLayout): readonly Opener[] {
  return layout === 'phone'
    ? OPENERS.filter((opener) => opener !== 'eventBell' && opener !== 'eventBellGone')
    : OPENERS;
}

/** Where ‹ takes the event: Events as today, back when the screen it names is really under the event, else straight to that screen, Search with what was typed (an iPad closes its palette before the event opens). */
export function wayBack(
  screen: BackScreen,
  over: Opener,
  opened: Opened | undefined,
  language: FrameIn = 'en',
): 'events' | 'back' | string {
  if (screen === 'events') return 'events';
  if (screen === 'event' && over === 'eventBellGone') return EVENT_BEHIND_GONE;
  const asOpened = opened != null && over === opened.opener;
  // The demo's bell is its own screen even on an iPad, where the product's popover leaves nothing under the event.
  const under = over !== 'notifications' || screen === 'notifications';
  if (asOpened && opened.pushed && opensOver(over) && under) return 'back';
  const term = asOpened ? opened.term : null;

  return screen === 'search' && term != null && term !== ''
    ? `${BACK_HREF.search}?q=${encodeURIComponent(term)}`
    : backHref(screen, language);
}

/** Where a notification about the sample event opens it: Changed guests at its Guests filtered to Changed since you looked, the rest at its Overview. */
export function bellOpens(key: string): 'guests' | 'overview' {
  return key === 'replies' ? 'guests' : 'overview';
}

export function bellHref(key: string): string {
  const event = '/demo/events/evt-wed-4';

  return withFrom(
    bellOpens(key) === 'guests' ? `${event}?area=guests&filter=changed` : event,
    'eventBell',
  );
}

/** The picker's words for each opener; on a phone an audit log event opens from the entry's own screen. */
export function openerWords(opener: Opener, layout: CoverLayout): string {
  switch (opener) {
    case 'events':
      return 'Events list';
    case 'happeningNow':
      return 'Happening now';
    case 'today':
      return 'Today';
    case 'todayNew':
      return 'New event from Today';
    case 'calendar':
      return 'Calendar';
    case 'calendarNew':
      return 'New event from the Calendar';
    case 'search':
      return 'Search';
    case 'notifications':
      return layout === 'phone' ? 'Notifications' : 'The bell over Today';
    case 'audit':
      return layout === 'phone' ? 'An audit log entry' : 'Audit log';
    case 'whosHere':
      return "Who's here, then a push";
    case 'settings':
      return layout === 'phone' ? 'Settings, then a push' : 'The bell over Settings';
    case 'untitled':
      return 'A screen with no title';
    case 'eventBell':
      return "Another event's page, from the bell";
    case 'eventBellGone':
      return 'That event, deleted while this one is open';
    case 'outside':
      return 'A link from outside';
    case 'notificationStart':
      return 'A notification that started the app';
    case 'signIn':
      return 'After signing in';
  }
}

const BOARD_EVENT = '/demo/events/evt-wed-4';

export const BEHIND_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...OPENERS.map((opener) => ({
    title: `‹ over ${openerWords(opener, 'portrait')}`,
    what:
      opener === 'audit'
        ? 'Audit log on an iPad, Entry on a phone'
        : opener === 'notifications'
          ? 'Notifications on a phone; on an iPad the popover closes, ‹ Today'
          : opener === 'eventBell'
            ? 'iPad upright: ‹ Event, back to the event behind, its Guests filtered to Coming'
            : opener === 'eventBellGone'
              ? 'iPad upright: ‹ Event still, and that page reads This event is not available'
              : opener === 'untitled'
                ? 'No title to name: ‹ Back, back to that screen'
                : opensOver(opener)
                  ? 'Names it and goes back to it'
                  : 'Nothing behind it: Events, as today',
    href: fromOnly(BOARD_EVENT, opener),
  })),
  {
    title: '‹ Notificaciones · Actualizando…',
    what: 'The iPhone SE in Spanish: whole beside it, its own line at larger sizes',
    href: `${fromOnly(BOARD_EVENT, 'notifications')}&lang=es&refreshing=1`,
  },
  {
    title: '‹ Quién está aquí',
    what: "The iPhone SE in Spanish over Who's here: whole, or ‹ Volver where it will not sit whole",
    href: `${fromOnly(BOARD_EVENT, 'whosHere')}&lang=es`,
  },
  {
    title: '‹ Today · Refreshing…',
    what: 'Any opener: Refreshing… beside ‹, from the picker',
    href: `${fromOnly(BOARD_EVENT, 'today')}&refreshing=1`,
  },
  {
    title: 'The bell over the event already open',
    what: 'iPad: no second page; Changed guests opens its Guests filtered to changed, ‹ as before',
    href: `${fromOnly(BOARD_EVENT, 'today')}&bell=open`,
  },
  {
    title: '‹ Today after a move',
    what: 'Its link moved the account into Casa Lumen, over Today (sc-80863)',
    href: `${BOARD_EVENT}?link=moved&from=today`,
  },
];
