export interface MessagesTextSizeBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-193351's states: an event's Messages on a phone at its own text size. Set the system text size first (iOS accessibility XXXL on an iPhone SE, in portrait), then open each. */
export const MESSAGES_TEXT_SIZE_BOARDS: readonly MessagesTextSizeBoard[] = [
  {
    title: 'English · one guest',
    what: 'Automatic messages above Needs you, as the product; from 1.35× on a phone the To chip, All guests · 142, and Write to your guests follow the last row in the scroll; Chiamaka Obi’s row comes clear of them and of the tab bar, and opens their conversation; Messages in the tab bar carries its badge, 1',
    href: '/demo/messages-text-size?lang=en&list=one',
  },
  {
    title: 'French · one guest',
    what: 'The same in French: Messages, À traiter · 1, then Écrire à vos invités under the row',
    href: '/demo/messages-text-size?lang=fr&list=one',
  },
  {
    title: 'English · enough guests to scroll',
    what: 'Twelve guests: open Chiamaka Obi, Messages back, then scroll to Élodie Martin and open theirs; the composer comes after that row',
    href: '/demo/messages-text-size?lang=en&list=many',
  },
  {
    title: 'French · enough guests to scroll',
    what: 'The twelve in French, first and last each opened, Messages between them',
    href: '/demo/messages-text-size?lang=fr&list=many',
  },
  {
    title: 'English · an unmatched sender among the guests',
    what: 'm.dubois@orange.fr comes second, at 18:09: the address wraps whole, Not matched beside it only where both fit whole on one line, so here under it, then Email · their message on two lines and the time under that, as a guest’s row; it opens the Messages demo’s sender not matched',
    href: '/demo/messages-text-size?lang=en&list=many&sender=shown',
  },
  {
    title: 'French · an unmatched sender among the guests',
    what: 'The same in French: Sans invité associé under the address, À traiter · 13',
    href: '/demo/messages-text-size?lang=fr&list=many&sender=shown',
  },
  {
    title: 'Default size · composer pinned (regression)',
    what: 'On the phone below 1.35×, the composer stays pinned above the tab bar as today',
    href: '/demo/messages-text-size?lang=en&list=many&arrangement=pinned',
  },
  {
    title: 'Composer in the scroll at any size',
    what: 'The large-text arrangement at this phone’s own size, to review it without changing the system setting',
    href: '/demo/messages-text-size?lang=fr&list=many&arrangement=whole',
  },
];

/** sc-195847's states: the Messages tab's count on the event's floating bar at the largest text size, the rows under Needs you set by the count so the list, its number and the badge agree. Set iOS accessibility XXXL on an iPhone SE in portrait, open each, then tap Overview. */
export const MESSAGES_BADGE_SIZE_BOARDS: readonly MessagesTextSizeBoard[] = [
  {
    title: 'English · 10 waiting, 2 not matched',
    what: 'Needs you · 12 lists ten guests and two unmatched senders; the badge reads 12 on one line, inside the bar, on Messages and on Overview; heard as Messages, 10 waiting, 2 not matched, with no stop of its own',
    href: '/demo/messages-text-size?lang=en&count=mixed',
  },
  {
    title: 'French · 10 waiting, 2 not matched',
    what: 'The same in French: Needs you · 12, the badge 12 whole, heard as Messages, 10 en attente, 2 sans invité associé',
    href: '/demo/messages-text-size?lang=fr&count=mixed',
  },
  {
    title: 'English · 10 waiting',
    what: 'Needs you · 10 lists ten guests; the badge reads 10 on one line, on Messages and on Overview',
    href: '/demo/messages-text-size?lang=en&count=ten',
  },
  {
    title: 'French · 1 waiting',
    what: 'Needs you · 1 lists one guest; the badge reads 1',
    href: '/demo/messages-text-size?lang=fr&count=one',
  },
  {
    title: 'English · nothing waiting',
    what: 'No Needs you, as the product leaves it out; no badge on Messages, and its name is Messages alone',
    href: '/demo/messages-text-size?lang=en&count=none',
  },
];

/** sc-196444's states: the last two rows of a long Messages list on an iPhone in portrait, keyboard down, each opened from the middle with one tap. Each opens at the end of the list; set the system text size first. */
export const MESSAGES_LAST_ROWS_BOARDS: readonly MessagesTextSizeBoard[] = [
  {
    title: 'Default size · the end of the list, composer pinned',
    what: 'At the default iOS text size: Zainab Bello and Élodie Martin, the last two rows, sit whole above the pinned To · All guests · 142 and Write to your guests, with 16 between the last row and the composer and 16 between the composer and the tab bar; tap the middle of each once to open it, Messages brings you back here at the end',
    href: '/demo/messages-text-size?lang=en&list=many&at=end',
  },
  {
    title: 'Accessibility Medium · the end of the list, composer in the scroll',
    what: 'At iOS accessibility Medium: the last two rows, then the composer under them, scroll whole above the tab bar with 16 to spare; tap the middle of each row once to open it, Messages brings you back here at the end',
    href: '/demo/messages-text-size?lang=en&list=many&at=end',
  },
  {
    title: 'French · the end of the list',
    what: 'The same in French at the system’s own text size: Écrire à vos invités, pinned or in the scroll by the size',
    href: '/demo/messages-text-size?lang=fr&list=many&at=end',
  },
  {
    title: 'iPhone SE at XXXL · the end of the list (regression)',
    what: 'In English and French at iOS accessibility XXXL: the last row comes whole above the tab bar and opens with one tap; Write to your guests follows it inside the scroll',
    href: '/demo/messages-text-size?lang=en&list=many&at=end',
  },
  {
    title: 'Default size · Write to your guests (regression)',
    what: 'At the default size the pinned Write to your guests still opens New message',
    href: '/demo/messages-text-size?lang=en&list=many&arrangement=pinned&at=end',
  },
];
