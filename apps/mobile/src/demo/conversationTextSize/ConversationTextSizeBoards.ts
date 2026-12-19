export interface ConversationTextSizeBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-191235's and sc-193359's states: a guest's conversation at the phone's own text size. Set the system text size first (iOS accessibility XXXL, Android 150% or 200%), then open each. */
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
  {
    title: 'English · keyboard open (sc-193359)',
    what: 'Write your answer opens with the keys up: the one scroll ends at their top, the field and Send sit just above them, and the header and oldest entry are a scroll up',
    href: '/demo/conversation-text-size?lang=en&history=long&focus=yes',
  },
  {
    title: 'English · long draft, keyboard open (sc-193359)',
    what: 'A draft taller than the room above the keys: the field stops at that room and scrolls inside itself, so the line being typed or edited stays beside Send. Dismiss the keys (drag on iOS, Back on Android) and the draft fills the scroll again',
    href: '/demo/conversation-text-size?lang=en&history=long&draft=long&focus=yes',
  },
  {
    title: 'French · long draft, keyboard open (sc-193359)',
    what: 'The same in French, where every line runs longer',
    href: '/demo/conversation-text-size?lang=fr&history=long&draft=long&focus=yes',
  },
  {
    title: 'Default size · pinned, keyboard open (sc-193359)',
    what: 'Android at the default size: the header stays at the top, the notice, field and Send stay pinned above the keys, and the transcript scrolls between them',
    href: '/demo/conversation-text-size?lang=en&history=long&draft=long&focus=yes&arrangement=pinned',
  },
];
