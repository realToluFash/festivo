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
