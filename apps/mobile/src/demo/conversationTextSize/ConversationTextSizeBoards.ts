export interface ConversationTextSizeBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-191235's states: a guest's conversation at the phone's own text size. Set the system text size first (iOS accessibility XXXL, Android 150% or 200%), then open each. */
export const CONVERSATION_TEXT_SIZE_BOARDS: readonly ConversationTextSizeBoard[] = [
  {
    title: 'English · change note',
    what: 'From 1.35× on a phone, header, transcript, reply notice and Write your answer share one scroll; it opens at the newest entry',
    href: '/demo/conversation-text-size?lang=en',
  },
  {
    title: 'French · change note',
    what: 'The same in French: Non envoyé · Aucune adresse e-mail, SMS · Remis, then Pas encore vu, every line reachable',
    href: '/demo/conversation-text-size?lang=fr',
  },
  {
    title: 'French · their page opened',
    what: 'Both results, then Vu à 19:02 under them',
    href: '/demo/conversation-text-size?lang=fr&seen=yes',
  },
  {
    title: 'English · history that scrolls',
    what: 'An earlier day of questions and answers: scroll up past the header to the oldest, down past the field to the newest',
    href: '/demo/conversation-text-size?lang=en&history=long',
  },
  {
    title: 'French · history that scrolls',
    what: 'The long history in French',
    href: '/demo/conversation-text-size?lang=fr&history=long',
  },
  {
    title: 'Default size · pinned (regression)',
    what: 'Below 1.35×, and on iPad in both orientations at any size, the header and the reply stay pinned as today',
    href: '/demo/conversation-text-size?lang=en&history=long&arrangement=pinned',
  },
  {
    title: 'One scroll at any size',
    what: 'The large-text arrangement at this phone’s own size, to review it without changing the system setting',
    href: '/demo/conversation-text-size?lang=fr&history=long&arrangement=whole',
  },
];
