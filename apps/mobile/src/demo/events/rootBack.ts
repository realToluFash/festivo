import type { CoverLayout } from '../../components/TodayCover.tsx';
import { MESSAGES_RETURN_BOARDS } from './messagesReturn.ts';

export type RootBack = 'pushed' | 'contextual' | 'opener' | 'events';

/** One exit from the event at every tab root, on the phone and upright (sc-190507): the screen the event was opened over, else Events. A page pushed inside an area goes back within it, and a contextual way back, as Seating's ‹ Guests for a guest, stays on the phone. Landscape's Back is the sidebar's, `sidebarBackOf`. */
export function rootBackOf({
  layout,
  pushed,
  contextual,
  opener,
}: {
  layout: Exclude<CoverLayout, 'landscape'>;
  pushed: boolean;
  contextual: boolean;
  opener: boolean;
}): RootBack {
  if (pushed) return 'pushed';
  if (contextual && layout === 'phone') return 'contextual';

  return opener ? 'opener' : 'events';
}

export interface SidebarBack {
  label: string;
  heard: string;
  onPress: () => void;
}

/** Landscape's sidebar Back: the screen the event was opened over, else Events, whatever page sits beside it (sc-190507). */
export function sidebarBackOf(
  behind: { name: string | null; short: string; heard: string; onPress: () => void } | undefined,
  events: SidebarBack,
): SidebarBack {
  if (behind == null) return events;

  return { label: behind.name ?? behind.short, heard: behind.heard, onPress: behind.onPress };
}

const EVENT = '/demo/events/evt-wed-4';

/** The boards sc-190507 asks for, on phone and tablet in both orientations: the opener's ‹ at every tab root, a page's own ‹ inside a tab, and Events with nothing behind the event. */
export const TAB_ROOT_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Opened from Today',
    what: 'Tap the Wedding: Overview reads ‹ Today. Switch to Guests, Menu, Seating and More › People: still ‹ Today, one tap back to Today',
    href: '/demo/today',
  },
  {
    title: '‹ Today on Guests',
    what: 'Overview switched to Guests: ‹ Today, and in landscape the sidebar’s Back reads Today',
    href: `${EVENT}?from=today&area=guests`,
  },
  {
    title: '‹ Today on More › People',
    what: 'People, reached through More on the phone, the pills upright and the sidebar in landscape',
    href: `${EVENT}?from=today&area=people`,
  },
  {
    title: 'Guest details › ‹ Guests',
    what: 'Inside Guests a guest’s page goes back to the list; beside the list in landscape, the sidebar still reads Today',
    href: `${EVENT}?from=today&area=guests&state=guest`,
  },
  {
    title: '‹ Calendar on Guests',
    what: 'Opened from the Calendar, then Guests: ‹ Calendar, back to the same month and day',
    href: `${EVENT}?from=calendar&area=guests`,
  },
  {
    title: '‹ Notifications on filtered Guests',
    what: 'Phone: a notification opens Guests filtered to Changed since you looked; ‹ Notifications goes back to the list',
    href: `${EVENT}?from=notifications&area=guests&filter=changed`,
  },
  {
    title: '‹ Event from the bell over an event',
    what: 'iPad upright: another event from the bell, then a tab switch; ‹ Event goes back to the first event at Guests, Coming',
    href: `${EVENT}?from=eventBell&area=guests&filter=changed`,
  },
  ...MESSAGES_RETURN_BOARDS,
  {
    title: '‹ Events with no opener',
    what: 'A cold link straight to Guests: nothing in the app behind it, so ‹ Events opens Events',
    href: `${EVENT}?area=guests`,
  },
];
